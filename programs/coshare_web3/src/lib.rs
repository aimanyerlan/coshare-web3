use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

pub mod errors;
pub mod events;
pub mod state;
pub mod usdc;
pub mod fees;

pub use errors::*;
pub use events::*;
pub use state::*;
pub use usdc::*;

declare_id!("GyATe8zmnSQ54Dc4HhLRZrZLJUbWf4av1rUJYiNcPHJt");

#[program]
pub mod coshare_web3 {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        msg!("Greetings from: {:?}", ctx.program_id);
        Ok(())
    }

    pub fn create_usdc_group(
        ctx: Context<CreateUsdcGroup>,
        group_id: u64,
        name: String,
        price_per_member: u64,
        max_members: u8,
        deadline: i64,
        activation_deadline: i64,
    ) -> Result<()> {
        usdc::handle_create_usdc_group(
            ctx,
            group_id,
            name,
            price_per_member,
            max_members,
            deadline,
            activation_deadline,
        )
    }

    pub fn join_usdc_group(ctx: Context<JoinUsdcGroup>) -> Result<()> {
        usdc::handle_join_usdc_group(ctx)
    }

    pub fn mark_usdc_activated(ctx: Context<MarkUsdcActivated>) -> Result<()> {
        usdc::handle_mark_usdc_activated(ctx)
    }

    pub fn confirm_usdc_access(ctx: Context<ConfirmUsdcAccess>) -> Result<()> {
        usdc::handle_confirm_usdc_access(ctx)
    }

    pub fn release_usdc_funds(ctx: Context<ReleaseUsdcFunds>) -> Result<()> {
        usdc::handle_release_usdc_funds(ctx)
    }

    pub fn cancel_usdc_group(ctx: Context<CancelUsdcGroup>) -> Result<()> {
        usdc::handle_cancel_usdc_group(ctx)
    }

    pub fn refund_usdc(ctx: Context<RefundUsdc>) -> Result<()> {
        usdc::handle_refund_usdc(ctx)
    }

    pub fn close_usdc_vault(ctx: Context<CloseUsdcVault>) -> Result<()> {
        usdc::handle_close_usdc_vault(ctx)
    }

    pub fn create_group(
        ctx: Context<CreateGroup>,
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
        group.status = GroupStatus::Open;
        group.bump = ctx.bumps.group;

        let vault = &mut ctx.accounts.vault;

        vault.group = group.key();
        vault.bump = ctx.bumps.vault;

        let fee_config = &mut ctx.accounts.fee_config;

        fee_config.group = group.key();
        fee_config.treasury = fees::TREASURY;
        fee_config.fee_bps = fees::FEE_BPS as u16;
        fee_config.bump = ctx.bumps.fee_config;

        msg!("Subscription group created successfully");

        Ok(())
    }

    pub fn join_group(ctx: Context<JoinGroup>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        let group = &mut ctx.accounts.group;

        require!(
            group.status == GroupStatus::Open,
            CoShareError::InvalidStatus
        );

        require!(
            group.paid_members < group.max_members,
            CoShareError::GroupFull
        );

        require!(now < group.deadline, CoShareError::DeadlinePassed);

        let amount = group.price_per_member;

        let cpi_accounts = Transfer {
            from: ctx.accounts.user.to_account_info(),
            to: ctx.accounts.vault.to_account_info(),
        };

        let cpi_context =
            CpiContext::new(ctx.accounts.system_program.to_account_info(), cpi_accounts);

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
            group.status = GroupStatus::Funded;

            msg!("Group is fully funded");
        }

        msg!("Member joined successfully");
        msg!("Amount paid: {} lamports", amount);

        Ok(())
    }

    pub fn mark_activated(ctx: Context<MarkActivated>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let group = &mut ctx.accounts.group;

        require!(
            group.status == GroupStatus::Funded,
            CoShareError::InvalidStatus
        );

        require!(
            now < group.activation_deadline,
            CoShareError::DeadlinePassed
        );

        group.status = GroupStatus::AwaitingConfirmation;

        msg!("Subscription activated");

        Ok(())
    }

    pub fn confirm_access(ctx: Context<ConfirmAccess>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        let group = &mut ctx.accounts.group;
        let member = &mut ctx.accounts.member;

        require!(
            group.status == GroupStatus::AwaitingConfirmation,
            CoShareError::InvalidStatus
        );

        require!(
            now < group.activation_deadline,
            CoShareError::DeadlinePassed
        );

        require!(!member.confirmed, CoShareError::AlreadyConfirmed);

        require!(!member.refunded, CoShareError::AlreadyRefunded);

        member.confirmed = true;

        group.confirmed_members = group
            .confirmed_members
            .checked_add(1)
            .ok_or(CoShareError::ArithmeticOverflow)?;

        msg!("Member confirmed subscription access");

        if group.confirmed_members == group.max_members {
            msg!("All members confirmed access");
        }

        Ok(())
    }

    pub fn release_funds(ctx: Context<ReleaseFunds>) -> Result<()> {
        let group = &mut ctx.accounts.group;

        require!(
            group.status == GroupStatus::AwaitingConfirmation,
            CoShareError::InvalidStatus
        );

        require!(
            group.confirmed_members == group.max_members,
            CoShareError::NotAllConfirmed
        );

        require!(
            group.paid_members == group.max_members,
            CoShareError::InvalidAccounting
        );

        let amount = group
            .price_per_member
            .checked_mul(group.paid_members as u64)
            .ok_or(CoShareError::ArithmeticOverflow)?;

        let config_info = ctx.accounts.fee_config.to_account_info();

        let (organizer_amount, fee_amount) =
            if config_info.owner == &crate::ID {
                let data = config_info.try_borrow_data()?;
                let mut bytes: &[u8] = &data;
                let config = FeeConfig::try_deserialize(&mut bytes)?;

                require_keys_eq!(
                    config.group,
                    group.key(),
                    CoShareError::InvalidAccounting
                );

                require_keys_eq!(
                    config.treasury,
                    fees::TREASURY,
                    CoShareError::Unauthorized
                );

                require!(
                    config.fee_bps == fees::FEE_BPS as u16,
                    CoShareError::InvalidAccounting
                );

                fees::calculate_fee(amount)?
            } else {
                require!(
                    config_info.owner == &system_program::ID
                        && config_info.data_is_empty(),
                    CoShareError::InvalidAccounting
                );

                // Legacy group without platform fee.
                (amount, 0)
            };

        let rent_minimum = Rent::get()?.minimum_balance(
            ctx.accounts.vault.to_account_info().data_len()
        );

        let required_balance = amount
            .checked_add(rent_minimum)
            .ok_or(CoShareError::ArithmeticOverflow)?;

        require!(
            ctx.accounts.vault.to_account_info().lamports()
                >= required_balance,
            CoShareError::VaultInsolvent
        );

        ctx.accounts.vault.sub_lamports(amount)?;

        ctx.accounts.organizer.add_lamports(organizer_amount)?;

        if fee_amount > 0 {
            ctx.accounts.treasury.add_lamports(fee_amount)?;

            emit!(PlatformFeeCollected {
                group: group.key(),
                treasury: ctx.accounts.treasury.key(),
                organizer: group.organizer,
                mint: None,
                total_amount: amount,
                organizer_amount,
                fee_amount,
                timestamp: Clock::get()?.unix_timestamp,
            });
        }

        group.status = GroupStatus::Completed;

        msg!("Total released: {} lamports", amount);
        msg!("Organizer received: {} lamports", organizer_amount);
        msg!("Platform fee: {} lamports", fee_amount);

        Ok(())
    }

    pub fn cancel_group(ctx: Context<CancelGroup>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let group = &mut ctx.accounts.group;

        match group.status {
            GroupStatus::Open => {
                require!(now >= group.deadline, CoShareError::DeadlineNotPassed);
            }

            GroupStatus::Funded | GroupStatus::AwaitingConfirmation => {
                require!(
                    now >= group.activation_deadline,
                    CoShareError::DeadlineNotPassed
                );

                require!(
                    group.confirmed_members < group.max_members,
                    CoShareError::InvalidStatus
                );
            }

            _ => {
                return err!(CoShareError::InvalidStatus);
            }
        }

        group.status = GroupStatus::Cancelled;

        msg!("Subscription group cancelled");

        Ok(())
    }

    pub fn refund(ctx: Context<Refund>) -> Result<()> {
        let group = &ctx.accounts.group;
        let member = &mut ctx.accounts.member;

        require!(
            group.status == GroupStatus::Cancelled,
            CoShareError::InvalidStatus
        );

        require!(!member.refunded, CoShareError::AlreadyRefunded);

        let amount = member.amount_paid;

        ctx.accounts.vault.sub_lamports(amount)?;
        ctx.accounts.user.add_lamports(amount)?;

        member.refunded = true;

        msg!("Refund completed: {} lamports", amount);

        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize {}

#[derive(Accounts)]
#[instruction(group_id: u64)]
pub struct CreateGroup<'info> {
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
        space = 8 + FeeConfig::INIT_SPACE,
        seeds = [b"fee", group.key().as_ref()],
        bump
    )]
    pub fee_config: Account<'info, FeeConfig>,

    #[account(mut)]
    pub organizer: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct JoinGroup<'info> {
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
pub struct MarkActivated<'info> {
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

    pub organizer: Signer<'info>,
}

#[derive(Accounts)]
pub struct ConfirmAccess<'info> {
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
            b"member",
            group.key().as_ref(),
            user.key().as_ref()
        ],
        bump = member.bump,
        has_one = group,
        constraint = member.wallet == user.key()
            @ CoShareError::Unauthorized
    )]
    pub member: Account<'info, Member>,

    pub user: Signer<'info>,
}

    #[derive(Accounts)]
    pub struct ReleaseFunds<'info> {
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
                b"vault",
                group.key().as_ref()
            ],
            bump = vault.bump,
            has_one = group
        )]
        pub vault: Account<'info, Vault>,

        /// CHECK: Canonical PDA address is validated by seeds.
        /// Existing configuration is validated in the handler.
        #[account(
            seeds = [
                b"fee",
                group.key().as_ref()
            ],
            bump
        )]
        pub fee_config: UncheckedAccount<'info>,

        #[account(
            mut,
            address = fees::TREASURY @ CoShareError::Unauthorized
        )]
        pub treasury: SystemAccount<'info>,

        #[account(mut)]
        pub organizer: Signer<'info>,
    }

#[derive(Accounts)]
pub struct CancelGroup<'info> {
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

    pub user: Signer<'info>,
}

#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(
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
        mut,
        seeds = [
            b"member",
            group.key().as_ref(),
            user.key().as_ref()
        ],
        bump = member.bump,
        has_one = group,
        constraint = member.wallet == user.key()
            @ CoShareError::Unauthorized
    )]
    pub member: Account<'info, Member>,

    #[account(mut)]
    pub user: Signer<'info>,
}
