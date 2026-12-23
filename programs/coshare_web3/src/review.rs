use anchor_lang::prelude::*;

use crate::errors::CoShareError;
use crate::events::*;
use crate::state::*;

pub const REVIEW_PERIOD: i64 = 24 * 60 * 60;
pub const DISPUTE_PERIOD: i64 = 72 * 60 * 60;

pub const ARBITRATOR: Pubkey = pubkey!("4262spi6jKiSpPfcJoKeavveMuCRpGikAbHZdtrQzi7o");

pub fn initialize_review(review: &mut ReviewState, group: Pubkey, bump: u8) -> Result<()> {
    review.group = group;
    review.arbitrator = ARBITRATOR;

    review.activated_at = 0;
    review.review_deadline = 0;

    review.reported_by = Pubkey::default();
    review.reported_at = 0;
    review.dispute_deadline = 0;

    review.resolution = DisputeResolution::None;
    review.bump = bump;

    Ok(())
}

pub fn start_review(
    review: &mut ReviewState,
    status: &mut GroupStatus,
    organizer: Pubkey,
    activation_deadline: i64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    require!(
        *status == GroupStatus::OptimisticFunded,
        CoShareError::InvalidStatus
    );

    require!(now < activation_deadline, CoShareError::DeadlinePassed);

    require!(
        review.review_deadline == 0,
        CoShareError::InvalidReviewState
    );

    review.activated_at = now;

    review.review_deadline = now
        .checked_add(REVIEW_PERIOD)
        .ok_or(CoShareError::ArithmeticOverflow)?;

    *status = GroupStatus::UnderReview;

    emit!(ReviewStarted {
        group: review.group,
        organizer,
        activated_at: now,
        review_deadline: review.review_deadline,
    });

    Ok(())
}

pub fn report_problem(
    review: &mut ReviewState,
    status: &mut GroupStatus,
    reporter: Pubkey,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    require!(
        *status == GroupStatus::UnderReview || *status == GroupStatus::Disputed,
        CoShareError::InvalidStatus
    );

    require!(review.review_deadline > 0, CoShareError::InvalidReviewState);

    require!(
        now < review.review_deadline,
        CoShareError::ReviewPeriodEnded
    );

    if *status == GroupStatus::UnderReview {
        require!(
            review.resolution == DisputeResolution::None,
            CoShareError::InvalidReviewState
        );

        review.reported_by = reporter;
        review.reported_at = now;

        review.dispute_deadline = review
            .review_deadline
            .checked_add(DISPUTE_PERIOD)
            .ok_or(CoShareError::ArithmeticOverflow)?;

        review.resolution = DisputeResolution::Pending;

        *status = GroupStatus::Disputed;
    } else {
        require!(
            review.resolution == DisputeResolution::Pending,
            CoShareError::NoActiveDispute
        );
    }

    emit!(ProblemReported {
        group: review.group,
        reporter,
        reported_at: now,
        dispute_deadline: review.dispute_deadline,
    });

    Ok(())
}

pub fn resolve_dispute(
    review: &mut ReviewState,
    status: &mut GroupStatus,
    arbitrator: Pubkey,
    refund_members: bool,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    require!(
        arbitrator == review.arbitrator,
        CoShareError::UnauthorizedArbitrator
    );

    require!(
        *status == GroupStatus::Disputed,
        CoShareError::NoActiveDispute
    );

    require!(
        review.resolution == DisputeResolution::Pending,
        CoShareError::NoActiveDispute
    );

    require!(
        now >= review.review_deadline,
        CoShareError::ReviewPeriodActive
    );

    require!(
        now < review.dispute_deadline,
        CoShareError::DisputeDeadlinePassed
    );

    if refund_members {
        review.resolution = DisputeResolution::RefundMembers;

        *status = GroupStatus::Cancelled;
    } else {
        review.resolution = DisputeResolution::ReleaseToOrganizer;

        *status = GroupStatus::UnderReview;
    }

    emit!(DisputeResolved {
        group: review.group,
        arbitrator,
        refund_members,
        timestamp: now,
    });

    Ok(())
}

pub fn expire_dispute(
    review: &mut ReviewState,
    status: &mut GroupStatus,
    caller: Pubkey,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    require!(
        *status == GroupStatus::Disputed,
        CoShareError::NoActiveDispute
    );

    require!(
        review.resolution == DisputeResolution::Pending,
        CoShareError::NoActiveDispute
    );

    require!(
        now >= review.dispute_deadline,
        CoShareError::DisputeDeadlineNotPassed
    );

    review.resolution = DisputeResolution::RefundMembers;

    *status = GroupStatus::Cancelled;

    emit!(DisputeExpired {
        group: review.group,
        caller,
        timestamp: now,
    });

    Ok(())
}

pub fn validate_release(review: &ReviewState, status: &GroupStatus) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    require!(
        *status == GroupStatus::UnderReview,
        CoShareError::InvalidStatus
    );

    require!(review.review_deadline > 0, CoShareError::InvalidReviewState);

    require!(
        now >= review.review_deadline,
        CoShareError::ReviewPeriodActive
    );

    require!(
        review.resolution == DisputeResolution::None
            || review.resolution == DisputeResolution::ReleaseToOrganizer,
        CoShareError::UnresolvedDispute
    );

    Ok(())
}
