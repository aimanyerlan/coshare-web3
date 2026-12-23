use anchor_lang::prelude::*;

use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, CloseAccount, Mint, Token, TokenAccount, TransferChecked},
};

use crate::errors::CoShareError;
use crate::events::*;
use crate::state::*;
use crate::fees;

pub const USDC_MINT: Pubkey = pubkey!("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");

pub const USDC_DECIMALS: u8 = 6;

pub fn handle_create_usdc_group(
    ctx: Context<CreateUsdcGroup>,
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
    group.mint = ctx.accounts.mint.key();
    group.price_per_member = price_per_member;
    group.max_members = max_members;
    group.paid_members = 0;
    group.confirmed_members = 0;
    group.refunded_members = 0;
    group.vault_closed = false;
    group.vault_bump = ctx.bumps.vault;
    group.deadline = deadline;
    group.activation_deadline = activation_deadline;
    group.status = GroupStatus::Open;
    group.bump = ctx.bumps.group;
    group.total_deposited = 0;
    group.total_refunded = 0;
    group.total_released = 0;

    let fee_config = &mut ctx.accounts.fee_config;

    fee_config.group = group.key();
    fee_config.treasury = fees::TREASURY;
    fee_config.fee_bps = fees::FEE_BPS as u16;
    fee_config.bump = ctx.bumps.fee_config;

    msg!("USDC subscription group created");
    msg!("Token vault: {}", ctx.accounts.vault.key());

    emit!(UsdcGroupCreated {
        group: group.key(),
        organizer: group.organizer,
        mint: group.mint,
        vault: ctx.accounts.vault.key(),
        price_per_member: group.price_per_member,
        max_members: group.max_members,
        deadline: group.deadline,
        activation_deadline: group.activation_deadline,
        timestamp: now,
    });
    Ok(())
}

#[derive(Accounts)]
#[instruction(group_id: u64)]
pub struct CreateUsdcGroup<'info> {
    #[account(
        init,
        payer = organizer,
        space = 8 + UsdcGroup::INIT_SPACE,
        seeds = [
            b"usdc_group",
            organizer.key().as_ref(),
            group_id.to_le_bytes().as_ref()
        ],
        bump
    )]
    pub group: Account<'info, UsdcGroup>,

    #[account(
        address = USDC_MINT @ CoShareError::InvalidMint,
        constraint = mint.decimals == USDC_DECIMALS
            @ CoShareError::InvalidDecimals
    )]
    pub mint: Account<'info, Mint>,

    #[account(
        init,
        payer = organizer,
        seeds = [
            b"usdc_vault",
            group.key().as_ref()
        ],
        bump,
        token::mint = mint,
        token::authority = group
    )]
    pub vault: Account<'info, TokenAccount>,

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

    pub token_program: Program<'info, Token>,

    pub associated_token_program: Program<'info, AssociatedToken>,

    pub system_program: Program<'info, System>,
}

pub fn handle_join_usdc_group(ctx: Context<JoinUsdcGroup>) -> Result<()> {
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

    require!(
        ctx.accounts.user_token_account.amount >= amount,
        CoShareError::InsufficientTokenBalance
    );

    // CPI to SPL Token Program
    let cpi_accounts = TransferChecked {
        from: ctx.accounts.user_token_account.to_account_info(),
        mint: ctx.accounts.mint.to_account_info(),
        to: ctx.accounts.vault.to_account_info(),
        authority: ctx.accounts.user.to_account_info(),
    };

    let cpi_context = CpiContext::new(ctx.accounts.token_program.to_account_info(), cpi_accounts);

    token::transfer_checked(cpi_context, amount, USDC_DECIMALS)?;

    group.total_deposited = group
        .total_deposited
        .checked_add(amount)
        .ok_or(CoShareError::ArithmeticOverflow)?;

    // Create member record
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

        msg!("USDC group is fully funded");
    }

    msg!("Member joined USDC group");
    msg!("Amount paid: {} USDC base units", amount);

    emit!(UsdcMemberJoined {
        group: group.key(),
        member: member.key(),
        wallet: member.wallet,
        amount,
        paid_members: group.paid_members,
        total_deposited: group.total_deposited,
        timestamp: now,
    });

    if group.status == GroupStatus::Funded {
        emit!(UsdcGroupFunded {
            group: group.key(),
            total_deposited: group.total_deposited,
            timestamp: now,
        });
    }

    Ok(())
}

#[derive(Accounts)]
pub struct JoinUsdcGroup<'info> {
    #[account(
        mut,
        seeds = [
            b"usdc_group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump
    )]
    pub group: Account<'info, UsdcGroup>,

    #[account(
        address = USDC_MINT @ CoShareError::InvalidMint,
        constraint = mint.key() == group.mint
            @ CoShareError::InvalidMint,
        constraint = mint.decimals == USDC_DECIMALS
            @ CoShareError::InvalidDecimals
    )]
    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [
            b"usdc_vault",
            group.key().as_ref()
        ],
        bump = group.vault_bump,
        token::mint = mint,
        token::authority = group
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = user
    )]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(
        init,
        payer = user,
        space = 8 + UsdcMember::INIT_SPACE,
        seeds = [
            b"usdc_member",
            group.key().as_ref(),
            user.key().as_ref()
        ],
        bump
    )]
    pub member: Account<'info, UsdcMember>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub token_program: Program<'info, Token>,

    pub system_program: Program<'info, System>,
}

pub fn handle_mark_usdc_activated(ctx: Context<MarkUsdcActivated>) -> Result<()> {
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

    msg!("USDC subscription activated");

    emit!(UsdcGroupActivated {
        group: group.key(),
        organizer: group.organizer,
        timestamp: now,
    });

    Ok(())
}

#[derive(Accounts)]
pub struct MarkUsdcActivated<'info> {
    #[account(
        mut,
        seeds = [
            b"usdc_group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump,
        has_one = organizer @ CoShareError::Unauthorized
    )]
    pub group: Account<'info, UsdcGroup>,

    pub organizer: Signer<'info>,
}

pub fn handle_confirm_usdc_access(ctx: Context<ConfirmUsdcAccess>) -> Result<()> {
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

    msg!("Member confirmed USDC subscription access");

    if group.confirmed_members == group.max_members {
        msg!("All USDC members confirmed access");
    }

    emit!(UsdcAccessConfirmed {
        group: group.key(),
        wallet: member.wallet,
        confirmed_members: group.confirmed_members,
        timestamp: now,
    });

    Ok(())
}

#[derive(Accounts)]
pub struct ConfirmUsdcAccess<'info> {
    #[account(
        mut,
        seeds = [
            b"usdc_group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump
    )]
    pub group: Account<'info, UsdcGroup>,

    #[account(
        mut,
        seeds = [
            b"usdc_member",
            group.key().as_ref(),
            user.key().as_ref()
        ],
        bump = member.bump,
        has_one = group,
        constraint = member.wallet == user.key()
            @ CoShareError::Unauthorized
    )]
    pub member: Account<'info, UsdcMember>,

    pub user: Signer<'info>,
}

pub fn handle_release_usdc_funds(
    ctx: Context<ReleaseUsdcFunds>,
) -> Result<()> {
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

    let liability = group.outstanding_liability()?;

    require!(
        liability == amount,
        CoShareError::InvalidAccounting
    );

    require!(
        ctx.accounts.vault.amount >= liability,
        CoShareError::VaultInsolvent
    );

    // Read platform fee configuration.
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
                config_info.owner == &anchor_lang::system_program::ID
                    && config_info.data_is_empty(),
                CoShareError::InvalidAccounting
            );

            // Legacy groups have no platform fee.
            (amount, 0)
        };

    // Group PDA signs token transfers.
    let group_id = group.group_id.to_le_bytes();
    let bump = [group.bump];

    let seeds: &[&[u8]] = &[
        b"usdc_group",
        group.organizer.as_ref(),
        group_id.as_ref(),
        bump.as_ref(),
    ];

    let signer_seeds = &[seeds];

    // Transfer organizer's share.
    let organizer_transfer = TransferChecked {
        from: ctx.accounts.vault.to_account_info(),
        mint: ctx.accounts.mint.to_account_info(),
        to: ctx.accounts.organizer_token_account.to_account_info(),
        authority: group.to_account_info(),
    };

    token::transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            organizer_transfer,
            signer_seeds,
        ),
        organizer_amount,
        USDC_DECIMALS,
    )?;

    // Transfer platform commission.
    if fee_amount > 0 {
        let treasury_transfer = TransferChecked {
            from: ctx.accounts.vault.to_account_info(),
            mint: ctx.accounts.mint.to_account_info(),
            to: ctx.accounts.treasury_token_account.to_account_info(),
            authority: group.to_account_info(),
        };

        token::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                treasury_transfer,
                signer_seeds,
            ),
            fee_amount,
            USDC_DECIMALS,
        )?;

        emit!(PlatformFeeCollected {
            group: group.key(),
            treasury: ctx.accounts.treasury.key(),
            organizer: group.organizer,
            mint: Some(group.mint),
            total_amount: amount,
            organizer_amount,
            fee_amount,
            timestamp: Clock::get()?.unix_timestamp,
        });
    }

    // Record the entire amount leaving the vault.
    group.total_released = group
        .total_released
        .checked_add(amount)
        .ok_or(CoShareError::ArithmeticOverflow)?;

    group.status = GroupStatus::Completed;

    emit!(UsdcFundsReleased {
        group: group.key(),
        organizer: group.organizer,
        amount,
        total_released: group.total_released,
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!("Total released: {}", amount);
    msg!("Organizer received: {}", organizer_amount);
    msg!("Platform fee: {}", fee_amount);

    Ok(())
}

#[derive(Accounts)]
pub struct ReleaseUsdcFunds<'info> {
    #[account(
        mut,
        seeds = [
            b"usdc_group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump,
        has_one = organizer @ CoShareError::Unauthorized
    )]
    pub group: Account<'info, UsdcGroup>,

    #[account(
        address = USDC_MINT @ CoShareError::InvalidMint,
        constraint = mint.key() == group.mint
            @ CoShareError::InvalidMint,
        constraint = mint.decimals == USDC_DECIMALS
            @ CoShareError::InvalidDecimals
    )]
    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [
            b"usdc_vault",
            group.key().as_ref()
        ],
        bump = group.vault_bump,
        token::mint = mint,
        token::authority = group
    )]
    pub vault: Account<'info, TokenAccount>,

    /// CHECK: Canonical fee PDA is validated by seeds.
    /// Configuration data is validated in the handler.
    #[account(
        seeds = [
            b"fee",
            group.key().as_ref()
        ],
        bump
    )]
    pub fee_config: UncheckedAccount<'info>,

    #[account(
        address = fees::TREASURY @ CoShareError::Unauthorized
    )]
    pub treasury: SystemAccount<'info>,

    #[account(
        init_if_needed,
        payer = organizer,
        associated_token::mint = mint,
        associated_token::authority = treasury
    )]
    pub treasury_token_account: Account<'info, TokenAccount>,

    #[account(
        init_if_needed,
        payer = organizer,
        associated_token::mint = mint,
        associated_token::authority = organizer
    )]
    pub organizer_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub organizer: Signer<'info>,

    pub token_program: Program<'info, Token>,

    pub associated_token_program: Program<'info, AssociatedToken>,

    pub system_program: Program<'info, System>,
}

pub fn handle_cancel_usdc_group(ctx: Context<CancelUsdcGroup>) -> Result<()> {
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

    msg!("USDC subscription group cancelled");

    emit!(UsdcGroupCancelled {
        group: group.key(),
        outstanding_liability: group.outstanding_liability()?,
        timestamp: now,
    });

    Ok(())
}

#[derive(Accounts)]
pub struct CancelUsdcGroup<'info> {
    #[account(
        mut,
        seeds = [
            b"usdc_group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump
    )]
    pub group: Account<'info, UsdcGroup>,

    pub user: Signer<'info>,
}

pub fn handle_refund_usdc(ctx: Context<RefundUsdc>) -> Result<()> {
    let group = &mut ctx.accounts.group;
    let member = &mut ctx.accounts.member;

    require!(
        group.status == GroupStatus::Cancelled,
        CoShareError::InvalidStatus
    );

    require!(!member.refunded, CoShareError::AlreadyRefunded);

    let amount = member.amount_paid;

    let liability = group.outstanding_liability()?;

    require!(liability >= amount, CoShareError::InvalidAccounting);

    require!(
        ctx.accounts.vault.amount >= liability,
        CoShareError::VaultInsolvent
    );

    require!(
        ctx.accounts.vault.amount >= amount,
        CoShareError::InsufficientTokenBalance
    );

    let group_id = group.group_id.to_le_bytes();
    let bump = [group.bump];

    let seeds: &[&[u8]] = &[
        b"usdc_group",
        group.organizer.as_ref(),
        group_id.as_ref(),
        bump.as_ref(),
    ];

    let signer_seeds = &[seeds];

    let cpi_accounts = TransferChecked {
        from: ctx.accounts.vault.to_account_info(),
        mint: ctx.accounts.mint.to_account_info(),
        to: ctx.accounts.user_token_account.to_account_info(),
        authority: group.to_account_info(),
    };

    let cpi_context = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        cpi_accounts,
        signer_seeds,
    );

    token::transfer_checked(cpi_context, amount, USDC_DECIMALS)?;

    member.refunded = true;
    group.total_refunded = group
        .total_refunded
        .checked_add(amount)
        .ok_or(CoShareError::ArithmeticOverflow)?;
    group.refunded_members = group
        .refunded_members
        .checked_add(1)
        .ok_or(CoShareError::ArithmeticOverflow)?;

    require!(
        group.refunded_members <= group.paid_members,
        CoShareError::InvalidRefundCounter
    );

    msg!("USDC refund completed: {} base units", amount);

    emit!(UsdcRefundCompleted {
        group: group.key(),
        wallet: member.wallet,
        amount,
        total_refunded: group.total_refunded,
        refunded_members: group.refunded_members,
        outstanding_liability: group.outstanding_liability()?,
        timestamp: Clock::get()?.unix_timestamp,
    });

    Ok(())
}

#[derive(Accounts)]
pub struct RefundUsdc<'info> {
    #[account(
        mut,
        seeds = [
            b"usdc_group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump
    )]
    pub group: Account<'info, UsdcGroup>,

    #[account(
        address = USDC_MINT @ CoShareError::InvalidMint,
        constraint = mint.key() == group.mint
            @ CoShareError::InvalidMint,
        constraint = mint.decimals == USDC_DECIMALS
            @ CoShareError::InvalidDecimals
    )]
    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [
            b"usdc_vault",
            group.key().as_ref()
        ],
        bump = group.vault_bump,
        token::mint = mint,
        token::authority = group
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [
            b"usdc_member",
            group.key().as_ref(),
            user.key().as_ref()
        ],
        bump = member.bump,
        has_one = group,
        constraint = member.wallet == user.key()
            @ CoShareError::Unauthorized
    )]
    pub member: Account<'info, UsdcMember>,

    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = mint,
        associated_token::authority = user
    )]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub token_program: Program<'info, Token>,

    pub associated_token_program: Program<'info, AssociatedToken>,

    pub system_program: Program<'info, System>,
}

pub fn handle_close_usdc_vault(ctx: Context<CloseUsdcVault>) -> Result<()> {
    let group = &mut ctx.accounts.group;

    require!(!group.vault_closed, CoShareError::VaultAlreadyClosed);

    match group.status {
        GroupStatus::Completed => {}

        GroupStatus::Cancelled => {
            require!(
                group.refunded_members == group.paid_members,
                CoShareError::PendingRefunds
            );
        }

        _ => {
            return err!(CoShareError::GroupNotSettled);
        }
    }

    require!(
        group.outstanding_liability()? == 0,
        CoShareError::OutstandingLiabilities
    );

    require!(ctx.accounts.vault.amount == 0, CoShareError::VaultNotEmpty);

    let group_id = group.group_id.to_le_bytes();
    let bump = [group.bump];

    let seeds: &[&[u8]] = &[
        b"usdc_group",
        group.organizer.as_ref(),
        group_id.as_ref(),
        bump.as_ref(),
    ];

    let signer_seeds = &[seeds];

    let rent_amount = ctx.accounts.vault.to_account_info().lamports();

    let cpi_accounts = CloseAccount {
        account: ctx.accounts.vault.to_account_info(),
        destination: ctx.accounts.organizer.to_account_info(),
        authority: group.to_account_info(),
    };

    let cpi_context = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        cpi_accounts,
        signer_seeds,
    );

    token::close_account(cpi_context)?;

    group.vault_closed = true;

    msg!("USDC token vault closed");
    msg!("Returned lamports: {}", rent_amount);

    emit!(UsdcVaultClosed {
        group: group.key(),
        vault: ctx.accounts.vault.key(),
        organizer: group.organizer,
        caller: ctx.accounts.caller.key(),
        returned_lamports: rent_amount,
        timestamp: Clock::get()?.unix_timestamp,
    });

    Ok(())
}

#[derive(Accounts)]
pub struct CloseUsdcVault<'info> {
    #[account(
        mut,
        seeds = [
            b"usdc_group",
            group.organizer.as_ref(),
            group.group_id.to_le_bytes().as_ref()
        ],
        bump = group.bump,
        has_one = organizer @ CoShareError::Unauthorized,
        constraint = !group.vault_closed
            @ CoShareError::VaultAlreadyClosed
    )]
    pub group: Account<'info, UsdcGroup>,

    #[account(
        address = USDC_MINT @ CoShareError::InvalidMint,
        constraint = mint.key() == group.mint
            @ CoShareError::InvalidMint
    )]
    pub mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [
            b"usdc_vault",
            group.key().as_ref()
        ],
        bump = group.vault_bump,
        token::mint = mint,
        token::authority = group
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(mut)]
    pub organizer: SystemAccount<'info>,

    pub caller: Signer<'info>,

    pub token_program: Program<'info, Token>,
}
