import { ApiProperty } from '@nestjs/swagger';
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import type { OrderProposal } from '../curation/portfolio-order';

export type ReviewTrigger = 'schedule' | 'pending' | 'manual';
export type ReviewStatus = 'proposed' | 'applied' | 'dismissed' | 'superseded';

/**
 * One ordering assessment. It is a suggestion: the website changes only when
 * a content manager applies it, and only if the projects are still as they
 * were when it was made (stateHash).
 */
@Entity('portfolio_order_reviews')
export class PortfolioOrderReview extends BaseEntity {
  @ApiProperty({ enum: ['schedule', 'pending', 'manual'] })
  @Column()
  trigger: ReviewTrigger;

  @ApiProperty()
  @Column({ name: 'requested_by', default: '' })
  requestedBy: string;

  @ApiProperty()
  @Column({ name: 'state_hash' })
  stateHash: string;

  @ApiProperty()
  @Column({ type: 'jsonb' })
  proposal: OrderProposal;

  @ApiProperty({ enum: ['proposed', 'applied', 'dismissed', 'superseded'] })
  @Index()
  @Column({ default: 'proposed' })
  status: ReviewStatus;

  @ApiProperty()
  @Column({ name: 'decided_by', default: '' })
  decidedBy: string;

  @ApiProperty({ required: false })
  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt: Date | null;
}
