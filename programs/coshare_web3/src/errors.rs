use anchor_lang::prelude::*;

#[error_code]
pub enum CoShareError {
    #[msg("Subscription name cannot be empty")]
    EmptyName,

    #[msg("Subscription name is too long")]
    NameTooLong,

    #[msg("Price must be greater than zero")]
    InvalidPrice,

    #[msg("Group must have between 2 and 10 members")]
    InvalidMemberCount,

    #[msg("Deadline must be in the future")]
    InvalidDeadline,

    #[msg("Invalid activation deadline")]
    InvalidActivationDeadline,

    #[msg("You are not authorized to perform this action")]
    Unauthorized,

    #[msg("Invalid group status")]
    InvalidStatus,

    #[msg("Group is already full")]
    GroupFull,

    #[msg("Deadline has passed")]
    DeadlinePassed,

    #[msg("Deadline has not passed yet")]
    DeadlineNotPassed,

    #[msg("Access has already been confirmed")]
    AlreadyConfirmed,

    #[msg("Not all members have confirmed access")]
    NotAllConfirmed,

    #[msg("Funds have already been refunded")]
    AlreadyRefunded,

    #[msg("Arithmetic overflow")]
    ArithmeticOverflow,

    #[msg("Invalid USDC mint address")]
    InvalidMint,

    #[msg("USDC must have 6 decimals")]
    InvalidDecimals,

    #[msg("Invalid token account owner")]
    InvalidTokenOwner,

    #[msg("Insufficient token balance")]
    InsufficientTokenBalance,

    #[msg("Token vault has already been closed")]
    VaultAlreadyClosed,

    #[msg("Group has not reached a terminal status")]
    GroupNotSettled,

    #[msg("Not all members have received refunds")]
    PendingRefunds,

    #[msg("Token vault still contains tokens")]
    VaultNotEmpty,

    #[msg("Invalid refund counter")]
    InvalidRefundCounter,

    #[msg("Invalid financial accounting state")]
    InvalidAccounting,

    #[msg("Outstanding financial liabilities remain")]
    OutstandingLiabilities,

    #[msg("Vault balance is below outstanding liabilities")]
    VaultInsolvent,
}
