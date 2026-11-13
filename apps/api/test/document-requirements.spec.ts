import { ROLES } from '../src/users/account-status';
import { allowedDocuments, extForMime, optionalDocuments, requiredDocuments, sanitizeFileName } from '../src/documents/document-requirements';

describe('document requirements (docs/v1.1/10 section 5-3)', () => {
  it('required documents per role are exactly the table', () => {
    expect(requiredDocuments('student')).toEqual(['profile_photo']);
    expect(requiredDocuments('trainer')).toEqual(['profile_photo', 'national_card', 'coaching_certificate']);
    expect(requiredDocuments('club_manager')).toEqual(['profile_photo', 'national_card', 'club_license', 'club_stamp']);
    expect(requiredDocuments('organization')).toEqual(['national_card', 'establishment_notice', 'representative_letter']);
    expect(requiredDocuments('referee')).toEqual(['profile_photo', 'national_card', 'referee_certificate']);
  });
  it('optional documents: only the trainer education certificate', () => {
    expect(optionalDocuments('trainer')).toEqual(['education_certificate']);
    for (const r of ['student', 'club_manager', 'organization', 'referee'] as const) expect(optionalDocuments(r)).toEqual([]);
  });
  it('staff roles have no documents at all', () => {
    for (const r of ROLES.filter((x) => !['student', 'trainer', 'club_manager', 'organization', 'referee'].includes(x))) {
      expect(requiredDocuments(r)).toEqual([]);
      expect(allowedDocuments(r)).toEqual([]);
    }
  });
  it('allowed = required + optional, and never contains "other" or a type of another role', () => {
    expect(allowedDocuments('trainer')).toEqual(['profile_photo', 'national_card', 'coaching_certificate', 'education_certificate']);
    expect(allowedDocuments('student')).not.toContain('national_card');
    expect(allowedDocuments('organization')).not.toContain('profile_photo');
  });
  it('mime to extension is a strict allow-list', () => {
    expect(extForMime('image/jpeg')).toBe('jpg');
    expect(extForMime('image/png')).toBe('png');
    expect(extForMime('application/pdf')).toBe('pdf');
    for (const bad of ['image/svg+xml', 'text/html', 'image/gif', '', 'IMAGE/JPEG', '__proto__', 'constructor']) expect(extForMime(bad)).toBeNull();
  });
  it('file names are sanitised for display only: no path, control or bidi characters, max 120 code points', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\Users\\x\\scan.jpg')).toBe('scan.jpg');
    expect(sanitizeFileName('a\u0000b\u202Ec.jpg')).toBe('abc.jpg');
    expect(sanitizeFileName('کارت ملی.jpg')).toBe('کارت ملی.jpg');
    expect(sanitizeFileName('   ')).toBe('file');
    expect(sanitizeFileName('/')).toBe('file');
    expect([...sanitizeFileName('x'.repeat(500) + '.png')]).toHaveLength(120);
    expect([...sanitizeFileName('😀'.repeat(300))]).toHaveLength(120);
    expect(sanitizeFileName('\ud800.jpg')).not.toMatch(/[\ud800-\udfff]/);
  });
});
