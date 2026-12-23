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
    UnderReview,
    Disputed,
    OptimisticOpen,
    OptimisticFunded,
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

#[account]
#[derive(InitSpace)]
pub struct UsdcGroup {
    pub organizer: Pubkey,
    pub group_id: u64,

    #[max_len(64)]
    pub name: String,

    pub mint: Pubkey,
    pub price_per_member: u64,

    pub max_members: u8,
    pub paid_members: u8,
    pub confirmed_members: u8,
    pub refunded_members: u8,

    pub total_deposited: u64,
    pub total_refunded: u64,
    pub total_released: u64,

    pub deadline: i64,
    pub activation_deadline: i64,

    pub status: GroupStatus,

    pub vault_closed: bool,
    pub bump: u8,
    pub vault_bump: u8,
}

impl UsdcGroup {
    pub fn outstanding_liability(&self) -> Result<u64> {
        self.total_deposited
            .checked_sub(self.total_refunded)
            .and_then(|amount| amount.checked_sub(self.total_released))
            .ok_or_else(|| error!(crate::errors::CoShareError::InvalidAccounting))
    }
}

#[account]
#[derive(InitSpace)]
pub struct UsdcMember {
    pub group: Pubkey,
    pub wallet: Pubkey,
    pub amount_paid: u64,
    pub confirmed: bool,
    pub refunded: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct ReviewState {
    pub group: Pubkey,
    pub arbitrator: Pubkey,

    pub activated_at: i64,
    pub review_deadline: i64,

    pub reported_by: Pubkey,
    pub reported_at: i64,
    pub dispute_deadline: i64,

    pub resolution: DisputeResolution,

    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq, InitSpace)]
pub enum DisputeResolution {
    None,
    Pending,
    ReleaseToOrganizer,
    RefundMembers,
}

#[account]
#[derive(InitSpace)]
pub struct Complaint {
    pub group: Pubkey,
    pub reporter: Pubkey,
    pub reported_at: i64,
    pub bump: u8,
}
