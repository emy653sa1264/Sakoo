import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest, AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DocumentsService } from '../documents/documents.service';
import { Can } from '../rbac/can.decorator';
import {
  DocumentQueueQueryDto, DocumentQueueResultDto, DocumentReviewResultDto, DocumentUrlDto, RejectDocumentDto,
} from './admin-documents.dto';

const COMMON = 'UNAUTHORIZED | TOKEN_EXPIRED | SESSION_REVOKED';

/** Staff document review. Permission is the same as user administration (`manage_users`); the backend alone decides. */
@ApiTags('admin-documents')
@Controller('admin/documents')
@Can('manage_users')
export class AdminDocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'listAdminDocuments', summary: 'Document review queue (default status=uploaded), oldest first' })
  @ApiResponse({ status: 200, type: DocumentQueueResultDto })
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED' })
  @ApiResponse({ status: 401, description: COMMON })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY | ACCOUNT_NOT_APPROVED' })
  queue(@Query() q: DocumentQueueQueryDto): Promise<DocumentQueueResultDto> {
    return this.documents.adminQueue(q);
  }

  @Get(':id/url')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getAdminDocumentUrl', summary: 'Signed 5-minute download URL (audited as document.view)' })
  @ApiParam({ name: 'id', description: 'Document id' })
  @ApiResponse({ status: 200, type: DocumentUrlDto })
  @ApiResponse({ status: 401, description: COMMON })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY | ACCOUNT_NOT_APPROVED' })
  @ApiResponse({ status: 404, description: 'DOCUMENT_NOT_FOUND' })
  @ApiResponse({ status: 429, description: 'RATE_LIMITED: 60 per minute per admin' })
  @ApiResponse({ status: 503, description: 'SERVICE_UNAVAILABLE (storage unreachable)' })
  url(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: AuthedRequest): Promise<DocumentUrlDto> {
    return this.documents.adminUrl({ id: user.id, role: user.role }, id, req.ip);
  }

  @Post(':id/approve')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @ApiOperation({ operationId: 'approveAdminDocument', summary: 'Approve an uploaded document; approves the account when all required documents are approved' })
  @ApiParam({ name: 'id', description: 'Document id' })
  @ApiResponse({ status: 200, type: DocumentReviewResultDto })
  @ApiResponse({ status: 401, description: COMMON })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY | ACCOUNT_NOT_APPROVED' })
  @ApiResponse({ status: 404, description: 'DOCUMENT_NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'DOCUMENT_NOT_REVIEWABLE (not in status uploaded)' })
  approve(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: AuthedRequest): Promise<DocumentReviewResultDto> {
    return this.documents.approve({ id: user.id, role: user.role }, id, req.ip);
  }

  @Post(':id/reject')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @ApiOperation({ operationId: 'rejectAdminDocument', summary: 'Reject an uploaded document with a reason; rejecting a required document rejects the pending account' })
  @ApiParam({ name: 'id', description: 'Document id' })
  @ApiResponse({ status: 200, type: DocumentReviewResultDto })
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED (reason shorter than 5 characters or missing)' })
  @ApiResponse({ status: 401, description: COMMON })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY | ACCOUNT_NOT_APPROVED' })
  @ApiResponse({ status: 404, description: 'DOCUMENT_NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'DOCUMENT_NOT_REVIEWABLE (not in status uploaded)' })
  reject(@Param('id') id: string, @Body() body: RejectDocumentDto, @CurrentUser() user: AuthUser, @Req() req: AuthedRequest): Promise<DocumentReviewResultDto> {
    return this.documents.reject({ id: user.id, role: user.role }, id, body.reason, req.ip);
  }
}
