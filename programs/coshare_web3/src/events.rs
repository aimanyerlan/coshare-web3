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
pub struct PlatformFeeCollected {
    pub group: Pubkey,
    pub treasury: Pubkey,
    pub organizer: Pubkey,
    pub mint: Option<Pubkey>,
    pub total_amount: u64,
    pub organizer_amount: u64,
    pub fee_amount: u64,
    pub timestamp: i64,
}