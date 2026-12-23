use anchor_lang::prelude::*;
use crate::errors::CoShareError;

pub const TREASURY: Pubkey =
    pubkey!("CQCZKy1Z8NaY7xAkZuB9zh8QAwWjZW2qU58FyRRLNRTD");

pub const FEE_BPS: u64 = 500;
pub const BPS_DENOMINATOR: u64 = 10_000;

pub fn calculate_fee(amount: u64) -> Result<(u64, u64)> {
    let fee = ((amount as u128)
        * (FEE_BPS as u128)
        / (BPS_DENOMINATOR as u128)) as u64;

    let organizer_amount = amount
        .checked_sub(fee)
        .ok_or(CoShareError::ArithmeticOverflow)?;

    Ok((organizer_amount, fee))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sol_fee() {
        let (organizer, fee) =
            calculate_fee(1_000_000_000).unwrap();

        assert_eq!(organizer, 950_000_000);
        assert_eq!(fee, 50_000_000);
    }

    #[test]
    fn test_usdc_fee() {
        let (organizer, fee) =
            calculate_fee(10_000_000).unwrap();

        assert_eq!(organizer, 9_500_000);
        assert_eq!(fee, 500_000);
    }

    #[test]
    fn test_zero_amount() {
        assert_eq!(calculate_fee(0).unwrap(), (0, 0));
    }

    #[test]
    fn test_small_amount() {
        assert_eq!(calculate_fee(1).unwrap(), (1, 0));
    }

    #[test]
    fn test_max_amount() {
        let (organizer, fee) =
            calculate_fee(u64::MAX).unwrap();

        assert_eq!(organizer + fee, u64::MAX);
    }
}