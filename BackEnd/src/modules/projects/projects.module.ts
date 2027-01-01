import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PortfolioReviewController } from './curation/portfolio-review.controller';
import { PortfolioReviewService } from './curation/portfolio-review.service';
import { PortfolioOrderReview } from './entities/portfolio-order-review.entity';
import { Project } from './entities/project.entity';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';

@Module({
  imports: [TypeOrmModule.forFeature([Project, PortfolioOrderReview])],
  controllers: [ProjectsController, PortfolioReviewController],
  providers: [ProjectsService, PortfolioReviewService],
  exports: [ProjectsService],
})
export class ProjectsModule {}
