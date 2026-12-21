use anchor_lang::prelude::*;

declare_id!("GyATe8zmnSQ54Dc4HhLRZrZLJUbWf4av1rUJYiNcPHJt");

#[program]
pub mod coshare_web3 {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        msg!("Greetings from: {:?}", ctx.program_id);
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize {}
