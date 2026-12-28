import { Injectable } from '@nestjs/common';
import { map } from 'rxjs/operators';

@Injectable()
export class ResponseTransformInterceptor {
  intercept(context, next) {
    const request = context.switchToHttp().getRequest();

    return next.handle().pipe(
      map((data) => {
        if (data && typeof data === 'object' && 'success' in data && 'data' in data) {
          return {
            ...data,
            path: data.path || request.url,
            timestamp: data.timestamp || new Date().toISOString(),
          };
        }

        return {
          success: true,
          data,
          path: request.url,
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}
