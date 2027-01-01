import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { Role } from '../../../common/enums/role.enum';
import { PortfolioReviewService } from './portfolio-review.service';

/**
 * Admin only. Reading is open to the content roles; running, applying and
 * dismissing belong to the content manager. Who decided is taken from the
 * signed-in user, never from the request body.
 */
@ApiTags('Portfolio order reviews')
@ApiBearerAuth()
@Controller('portfolio-reviews')
export class PortfolioReviewController {
  constructor(private readonly reviews: PortfolioReviewService) {}

  @Roles(Role.ContentManager, Role.Editor)
  @Get('latest')
  latest() {
    return this.reviews.latest();
  }

  @Roles(Role.ContentManager)
  @Post('run')
  run(@CurrentUser() user: AuthUser) {
    return this.reviews.run(user.email);
  }

  @Roles(Role.ContentManager)
  @Post(':id/apply')
  apply(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.reviews.apply(id, user.email);
  }

  @Roles(Role.ContentManager)
  @Post(':id/dismiss')
  dismiss(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.reviews.dismiss(id, user.email);
  }
}
