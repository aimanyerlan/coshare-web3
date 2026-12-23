use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::errors::CoShareError;
use crate::review;
use crate::state::*;

#[derive(Accounts)]
#[instruction(group_id: u64)]
pub struct CreateOptimisticGroup<'info> {
    #[account(
        init,
        payer = organizer,
        space = 8 + Group::INIT_SPACE,
        seeds = [
            b"group",
            organizer.key().as_ref(),
            group_id.to_le_bytes().as_ref()
        ],
        bump
    )]
    pub group: Account<'info, Group>,

    #[account(
        init,
        payer = organizer,
        space = 8 + Vault::INIT_SPACE,
        seeds = [
            b"vault",
            group.key().as_ref()
        ],
        bump
    )]
    pub vault: Account<'info, Vault>,

    #[account(
        init,
        payer = organizer,
        space = 8 + ReviewState::INIT_SPACE,
        seeds = [
            b"review",
            group.key().as_ref()
        ],
        bump
    )]
    pub review: Account<'info, ReviewState>,

    #[account(mut)]
    pub organizer: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct JoinOptimisticGroup<'info> {
    #[account(
        mut,
        seeds = [
            b"group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump
    )]
    pub group: Account<'info, Group>,

    #[account(
        mut,
        seeds = [
            b"vault",
            group.key().as_ref()
        ],
        bump = vault.bump,
        has_one = group
    )]
    pub vault: Account<'info, Vault>,

    #[account(
        init,
        payer = user,
        space = 8 + Member::INIT_SPACE,
        seeds = [
            b"member",
            group.key().as_ref(),
            user.key().as_ref()
        ],
        bump
    )]
    pub member: Account<'info, Member>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ActivateOptimisticGroup<'info> {
    #[account(
        mut,
        seeds = [
            b"group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump,
        has_one = organizer @ CoShareError::Unauthorized
    )]
    pub group: Account<'info, Group>,

    #[account(
        mut,
        seeds = [
            b"review",
            group.key().as_ref()
        ],
        bump = review.bump,
        has_one = group
    )]
    pub review: Account<'info, ReviewState>,

    pub organizer: Signer<'info>,
}

pub fn handle_activate_optimistic_group(ctx: Context<ActivateOptimisticGroup>) -> Result<()> {
    let group = &mut ctx.accounts.group;

    let organizer = group.organizer;
    let activation_deadline = group.activation_deadline;

    review::start_review(
        &mut ctx.accounts.review,
        &mut group.status,
        organizer,
        activation_deadline,
    )
}

pub fn handle_create_optimistic_group(
    ctx: Context<CreateOptimisticGroup>,
    group_id: u64,
    name: String,
    price_per_member: u64,
    max_members: u8,
    deadline: i64,
    activation_deadline: i64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    require!(!name.trim().is_empty(), CoShareError::EmptyName);

    require!(name.len() <= 64, CoShareError::NameTooLong);

    require!(price_per_member > 0, CoShareError::InvalidPrice);

    require!(
        max_members >= 2 && max_members <= 10,
        CoShareError::InvalidMemberCount
    );

    require!(deadline > now, CoShareError::InvalidDeadline);

    require!(
        activation_deadline > deadline,
        CoShareError::InvalidActivationDeadline
    );

    require!(
        ctx.accounts.organizer.key() != review::ARBITRATOR,
        CoShareError::InvalidArbitrator
    );

    price_per_member
        .checked_mul(max_members as u64)
        .ok_or(CoShareError::ArithmeticOverflow)?;

    let group = &mut ctx.accounts.group;

    group.organizer = ctx.accounts.organizer.key();
    group.group_id = group_id;
    group.name = name;
    group.price_per_member = price_per_member;
    group.max_members = max_members;
    group.paid_members = 0;
    group.confirmed_members = 0;
    group.deadline = deadline;
    group.activation_deadline = activation_deadline;
    group.status = GroupStatus::OptimisticOpen;
    group.bump = ctx.bumps.group;

    let group_key = group.key();

    let vault = &mut ctx.accounts.vault;

    vault.group = group_key;
    vault.bump = ctx.bumps.vault;

    review::initialize_review(&mut ctx.accounts.review, group_key, ctx.bumps.review)?;

    msg!("Optimistic SOL group created");

    Ok(())
}

pub fn handle_join_optimistic_group(ctx: Context<JoinOptimisticGroup>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    let group = &mut ctx.accounts.group;

    require!(
        group.status == GroupStatus::OptimisticOpen,
        CoShareError::InvalidStatus
    );

    require!(
        group.paid_members < group.max_members,
        CoShareError::GroupFull
    );

    require!(now < group.deadline, CoShareError::DeadlinePassed);

    require!(
        ctx.accounts.user.key() != review::ARBITRATOR,
        CoShareError::InvalidArbitrator
    );

    let amount = group.price_per_member;

    let cpi_accounts = Transfer {
        from: ctx.accounts.user.to_account_info(),
        to: ctx.accounts.vault.to_account_info(),
    };

    let cpi_context = CpiContext::new(ctx.accounts.system_program.to_account_info(), cpi_accounts);

    system_program::transfer(cpi_context, amount)?;

    let member = &mut ctx.accounts.member;

    member.group = group.key();
    member.wallet = ctx.accounts.user.key();
    member.amount_paid = amount;
    member.confirmed = false;
    member.refunded = false;
    member.bump = ctx.bumps.member;

    group.paid_members = group
        .paid_members
        .checked_add(1)
        .ok_or(CoShareError::ArithmeticOverflow)?;

    if group.paid_members == group.max_members {
        group.status = GroupStatus::OptimisticFunded;

        msg!("Optimistic group fully funded");
    }

    msg!("Member joined optimistic group");
    msg!("Amount paid: {} lamports", amount);

    Ok(())
}

#[derive(Accounts)]
pub struct ReportSolProblem<'info> {
    #[account(
        mut,
        seeds = [
            b"group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump
    )]
    pub group: Account<'info, Group>,

    #[account(
        mut,
        seeds = [
            b"review",
            group.key().as_ref()
        ],
        bump = review.bump,
        has_one = group
    )]
    pub review: Account<'info, ReviewState>,

    #[account(
        seeds = [
            b"member",
            group.key().as_ref(),
            reporter.key().as_ref()
        ],
        bump = member.bump,
        has_one = group,
        constraint = member.wallet == reporter.key()
            @ CoShareError::Unauthorized
    )]
    pub member: Account<'info, Member>,

    #[account(
        init,
        payer = reporter,
        space = 8 + Complaint::INIT_SPACE,
        seeds = [
            b"complaint",
            group.key().as_ref(),
            reporter.key().as_ref()
        ],
        bump
    )]
    pub complaint: Account<'info, Complaint>,

    #[account(mut)]
    pub reporter: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handle_report_sol_problem(ctx: Context<ReportSolProblem>) -> Result<()> {
    require!(!ctx.accounts.member.refunded, CoShareError::AlreadyRefunded);

    require!(
        ctx.accounts.member.amount_paid > 0,
        CoShareError::InvalidPrice
    );

    let group_key = ctx.accounts.group.key();
    let reporter = ctx.accounts.reporter.key();
    let now = Clock::get()?.unix_timestamp;

    review::report_problem(
        &mut ctx.accounts.review,
        &mut ctx.accounts.group.status,
        reporter,
    )?;

    let complaint = &mut ctx.accounts.complaint;

    complaint.group = group_key;
    complaint.reporter = reporter;
    complaint.reported_at = now;
    complaint.bump = ctx.bumps.complaint;

    msg!("SOL payment complaint registered");

    Ok(())
}

#[derive(Accounts)]
pub struct ResolveSolDispute<'info> {
    #[account(
        mut,
        seeds = [
            b"group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump
    )]
    pub group: Account<'info, Group>,

    #[account(
        mut,
        seeds = [
            b"review",
            group.key().as_ref()
        ],
        bump = review.bump,
        has_one = group,
        has_one = arbitrator
            @ CoShareError::UnauthorizedArbitrator
    )]
    pub review: Account<'info, ReviewState>,

    pub arbitrator: Signer<'info>,
}

pub fn handle_resolve_sol_dispute(
    ctx: Context<ResolveSolDispute>,
    refund_members: bool,
) -> Result<()> {
    let arbitrator = ctx.accounts.arbitrator.key();

    review::resolve_dispute(
        &mut ctx.accounts.review,
        &mut ctx.accounts.group.status,
        arbitrator,
        refund_members,
    )
}

#[derive(Accounts)]
pub struct ExpireSolDispute<'info> {
    #[account(
        mut,
        seeds = [
            b"group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump
    )]
    pub group: Account<'info, Group>,

    #[account(
        mut,
        seeds = [
            b"review",
            group.key().as_ref()
        ],
        bump = review.bump,
        has_one = group
    )]
    pub review: Account<'info, ReviewState>,

    pub caller: Signer<'info>,
}

pub fn handle_expire_sol_dispute(ctx: Context<ExpireSolDispute>) -> Result<()> {
    let caller = ctx.accounts.caller.key();

    review::expire_dispute(
        &mut ctx.accounts.review,
        &mut ctx.accounts.group.status,
        caller,
    )
}

#[derive(Accounts)]
pub struct ReleaseOptimisticFunds<'info> {
    #[account(
        mut,
        seeds = [
            b"group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump,
        has_one = organizer @ CoShareError::Unauthorized
    )]
    pub group: Account<'info, Group>,

    #[account(
        seeds = [
            b"review",
            group.key().as_ref()
        ],
        bump = review.bump,
        has_one = group
    )]
    pub review: Account<'info, ReviewState>,

    #[account(
        mut,
        seeds = [
            b"vault",
            group.key().as_ref()
        ],
        bump = vault.bump,
        has_one = group
    )]
    pub vault: Account<'info, Vault>,

    #[account(mut)]
    pub organizer: Signer<'info>,
}

pub fn handle_release_optimistic_funds(ctx: Context<ReleaseOptimisticFunds>) -> Result<()> {
    let group = &mut ctx.accounts.group;

    review::validate_release(&ctx.accounts.review, &group.status)?;

    require!(
        group.paid_members == group.max_members,
        CoShareError::InvalidStatus
    );

    let amount = group
        .price_per_member
        .checked_mul(group.paid_members as u64)
        .ok_or(CoShareError::ArithmeticOverflow)?;

    let vault_info = ctx.accounts.vault.to_account_info();

    let rent_minimum = Rent::get()?.minimum_balance(vault_info.data_len());

    let required_balance = amount
        .checked_add(rent_minimum)
        .ok_or(CoShareError::ArithmeticOverflow)?;

    require!(
        vault_info.lamports() >= required_balance,
        CoShareError::VaultInsolvent
    );

    ctx.accounts.vault.sub_lamports(amount)?;
    ctx.accounts.organizer.add_lamports(amount)?;

    group.status = GroupStatus::Completed;

    msg!("Optimistic SOL funds released");
    msg!("Amount: {} lamports", amount);

    Ok(())
}

#[derive(Accounts)]
pub struct CancelOptimisticGroup<'info> {
    #[account(
        mut,
        seeds = [
            b"group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump
    )]
    pub group: Account<'info, Group>,

    pub caller: Signer<'info>,
}

pub fn handle_cancel_optimistic_group(ctx: Context<CancelOptimisticGroup>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    let group = &mut ctx.accounts.group;

    match group.status {
        GroupStatus::OptimisticOpen => {
            require!(now >= group.deadline, CoShareError::DeadlineNotPassed);
        }

        GroupStatus::OptimisticFunded => {
            require!(
                now >= group.activation_deadline,
                CoShareError::DeadlineNotPassed
            );
        }

        _ => {
            return err!(CoShareError::InvalidStatus);
        }
    }

    group.status = GroupStatus::Cancelled;

    msg!("Optimistic SOL group cancelled");

    Ok(())
}
