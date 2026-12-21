use anchor_lang::prelude::*;

pub mod errors;
pub mod state;

pub use errors::*;
pub use state::*;

declare_id!("GyATe8zmnSQ54Dc4HhLRZrZLJUbWf4av1rUJYiNcPHJt");

#[program]
pub mod coshare_web3 {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        msg!("Greetings from: {:?}", ctx.program_id);
        Ok(())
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

        msg!("Subscription group created successfully");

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

    #[account(mut)]
    pub organizer: Signer<'info>,

    pub system_program: Program<'info, System>,
}
