import { createParamDecorator } from '@nestjs/common';

/**
 * Extracts the authenticated user context attached by JwtAuthGuard.
 * Use with `@Bind(CurrentUser())` in Babel-compiled NestJS JavaScript controllers.
 */
export const CurrentUser = createParamDecorator((field, ctx) => {
  const request = ctx.switchToHttp().getRequest();
  const user = request?.user;
  if (!user) {
    return null;
  }
  return field ? user[field] : user;
});

/**
 * Helper for extracting the authenticated user context directly from a request object.
 */
export function getCurrentUser(request, field) {
  const user = request?.user;
  if (!user) {
    return null;
  }
  return field ? user[field] : user;
}
