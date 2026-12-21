use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Group {
    pub organizer: Pubkey,
    pub group_id: u64,

    #[max_len(64)]
    pub name: String,

    pub price_per_member: u64,
    pub max_members: u8,
    pub paid_members: u8,
    pub confirmed_members: u8,
    pub deadline: i64,
    pub activation_deadline: i64,
    pub status: GroupStatus,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq, InitSpace)]
pub enum GroupStatus {
    Open,
    Funded,
    AwaitingConfirmation,
    Completed,
    Cancelled,
}

#[account]
#[derive(InitSpace)]
pub struct Member {
    pub group: Pubkey,
    pub wallet: Pubkey,
    pub amount_paid: u64,
    pub confirmed: bool,
    pub refunded: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub group: Pubkey,
    pub bump: u8,
}
