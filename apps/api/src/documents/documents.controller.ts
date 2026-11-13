import { applyDecorators, Body, Controller, Delete, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.types';
import { AcceptsRegistrationOrAccess, RequestOwner, type Owner } from '../auth/decorators/registration-scope.decorator';
import { ipBucket } from '../common/ip';
import { DocumentCompletedDto, DocumentSummaryDto, UploadUrlRequest, UploadUrlResponseDto } from './documents.dto';
import { DocumentsService } from './documents.service';

const authDocs = () =>
  applyDecorators(
    ApiResponse({ status: 400, description: 'VALIDATION_FAILED (details.fields lists the offending fields; unknown fields such as userId are refused)' }),
    ApiResponse({ status: 503, description: 'SERVICE_UNAVAILABLE (storage, database or Redis unreachable; a half-finished delete is retried by the background sweeper)' }),
    ApiResponse({
      status: 401,
      description:
        'UNAUTHORIZED (no/invalid token, or a registration token that expired or whose account is no longer unverified) | TOKEN_EXPIRED | SESSION_REVOKED (revoked session, suspended or blocked account). ' +
        'Accepts a normal access token (any account status) OR a registration-scope token sent as Authorization: Bearer.',
    }),
    ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE (staff accounts have no documents) | CSRF_HEADER_REQUIRED (cookie-authenticated web request without x-requested-with: sakko-web)' }),
  );

const notFoundDoc = () => ApiResponse({ status: 404, description: 'DOCUMENT_NOT_FOUND (unknown id or another user\'s document: indistinguishable)' });
const idParam = () => ApiParam({ name: 'id', description: 'Document id' });

/**
 * Own documents only: the owner is taken from the verified token, the client never names a user, and every query
 * filters by that owner. Marked @AcceptsRegistrationOrAccess: no @Roles/@Can and no account-status requirement,
 * because an unverified/pending/rejected account must be able to manage its own papers.
 */
@ApiTags('documents')
@Controller('documents')
@AcceptsRegistrationOrAccess()
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  private who(owner: Owner, req: AuthedRequest) {
    return { userId: owner.userId, ip: ipBucket(req.ip) };
  }

  @Post('upload-url')
  @ApiOperation({ operationId: 'createDocumentUploadUrl', summary: 'Create a document row and a 5-minute presigned upload for it' })
  @ApiResponse({ status: 201, type: UploadUrlResponseDto })
  @authDocs()
  @ApiResponse({ status: 409, description: 'DOCUMENT_TYPE_NOT_ALLOWED (type not part of this role\'s document set) | DOCUMENT_LOCKED (an approved document of this type exists on an approved account)' })
  @ApiResponse({ status: 415, description: 'DOCUMENT_FORMAT_NOT_ALLOWED (mime not allowed for this type by documents.limits)' })
  @ApiResponse({ status: 422, description: 'DOCUMENT_TOO_LARGE (size above documents.limits for this type)' })
  @ApiResponse({ status: 429, description: 'DOCUMENT_UPLOAD_LIMIT: 30 requests per hour, or 30 uploads waiting (Retry-After header when time based)' })
  createUploadUrl(@RequestOwner() owner: Owner, @Req() req: AuthedRequest, @Body() body: UploadUrlRequest): Promise<UploadUrlResponseDto> {
    return this.documents.createUploadUrl(this.who(owner, req), body);
  }

  @Post(':id/complete')
  @HttpCode(200)
  @ApiOperation({ operationId: 'completeDocumentUpload', summary: 'Verify the uploaded file (size and content sniff) and mark it uploaded; idempotent' })
  @ApiResponse({ status: 200, type: DocumentCompletedDto })
  @idParam()
  @authDocs()
  @notFoundDoc()
  @ApiResponse({ status: 409, description: 'DOCUMENT_NOT_UPLOADED (no object in storage yet) | DOCUMENT_LOCKED (approved document on an approved account would be replaced, or the document was rejected by staff) | DOCUMENT_UPLOAD_EXPIRED (more than 1 hour since upload-url: request a new one)' })
  @ApiResponse({ status: 422, description: 'DOCUMENT_CONTENT_INVALID (content does not match the declared type: the object is deleted) | DOCUMENT_TOO_LARGE (stored object above the limit or the declared size: deleted)' })
  complete(@RequestOwner() owner: Owner, @Req() req: AuthedRequest, @Param('id') id: string): Promise<DocumentCompletedDto> {
    return this.documents.complete(this.who(owner, req), id);
  }

  @Get()
  @ApiOperation({ operationId: 'listMyDocuments', summary: 'My documents (no URLs, no storage keys)' })
  @ApiResponse({ status: 200, type: DocumentSummaryDto, isArray: true })
  @authDocs()
  list(@RequestOwner() owner: Owner, @Req() req: AuthedRequest): Promise<DocumentSummaryDto[]> {
    return this.documents.list(this.who(owner, req));
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteMyDocument', summary: 'Delete one of my documents and its file (never an approved one)' })
  @ApiResponse({ status: 204 })
  @idParam()
  @authDocs()
  @notFoundDoc()
  @ApiResponse({ status: 409, description: 'DOCUMENT_LOCKED (approved documents cannot be deleted by the user)' })
  async remove(@RequestOwner() owner: Owner, @Req() req: AuthedRequest, @Param('id') id: string): Promise<void> {
    await this.documents.remove(this.who(owner, req), id);
  }
}
