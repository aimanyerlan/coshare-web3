use anchor_lang::prelude::*;

#[event]
pub struct UsdcGroupCreated {
    pub group: Pubkey,
    pub organizer: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub price_per_member: u64,
    pub max_members: u8,
    pub deadline: i64,
    pub activation_deadline: i64,
    pub timestamp: i64,
}

#[event]
pub struct UsdcMemberJoined {
    pub group: Pubkey,
    pub member: Pubkey,
    pub wallet: Pubkey,
    pub amount: u64,
    pub paid_members: u8,
    pub total_deposited: u64,
    pub timestamp: i64,
}

#[event]
pub struct UsdcGroupFunded {
    pub group: Pubkey,
    pub total_deposited: u64,
    pub timestamp: i64,
}

#[event]
pub struct UsdcGroupActivated {
    pub group: Pubkey,
    pub organizer: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct UsdcAccessConfirmed {
    pub group: Pubkey,
    pub wallet: Pubkey,
    pub confirmed_members: u8,
    pub timestamp: i64,
}

#[event]
pub struct UsdcFundsReleased {
    pub group: Pubkey,
    pub organizer: Pubkey,
    pub amount: u64,
    pub total_released: u64,
    pub timestamp: i64,
}

#[event]
pub struct UsdcGroupCancelled {
    pub group: Pubkey,
    pub outstanding_liability: u64,
    pub timestamp: i64,
}

#[event]
pub struct UsdcRefundCompleted {
    pub group: Pubkey,
    pub wallet: Pubkey,
    pub amount: u64,
    pub total_refunded: u64,
    pub refunded_members: u8,
    pub outstanding_liability: u64,
    pub timestamp: i64,
}

#[event]
pub struct UsdcVaultClosed {
    pub group: Pubkey,
    pub vault: Pubkey,
    pub organizer: Pubkey,
    pub caller: Pubkey,
    pub returned_lamports: u64,
    pub timestamp: i64,
}

#[event]
pub struct ReviewStarted {
    pub group: Pubkey,
    pub organizer: Pubkey,
    pub activated_at: i64,
    pub review_deadline: i64,
}

#[event]
pub struct ProblemReported {
    pub group: Pubkey,
    pub reporter: Pubkey,
    pub reported_at: i64,
    pub dispute_deadline: i64,
}

#[event]
pub struct DisputeResolved {
    pub group: Pubkey,
    pub arbitrator: Pubkey,
    pub refund_members: bool,
    pub timestamp: i64,
}

#[event]
pub struct DisputeExpired {
    pub group: Pubkey,
    pub caller: Pubkey,
    pub timestamp: i64,
}
