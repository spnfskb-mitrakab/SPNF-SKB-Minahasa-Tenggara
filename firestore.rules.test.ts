// Security rules verification cases matching security_spec.md Dirty Dozen
// Designed for @firebase/rules-unit-testing when run against Firestore emulator

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Privilege Escalation on User Create', collection: 'users', expect: 'PERMISSION_DENIED' },
  { id: 2, name: 'Self-Role Tampering on Update', collection: 'users', expect: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shadow Field Injection on LessonPlan', collection: 'lesson_plans', expect: 'PERMISSION_DENIED' },
  { id: 4, name: 'Email Spoofing (email_verified: false)', collection: 'institution', expect: 'PERMISSION_DENIED' },
  { id: 5, name: 'Identity Spoofing on Teaching Journal', collection: 'teaching_journals', expect: 'PERMISSION_DENIED' },
  { id: 6, name: 'Self-Approval State Shortcutting', collection: 'lesson_plans', expect: 'PERMISSION_DENIED' },
  { id: 7, name: 'Terminal State Tampering (APPROVED)', collection: 'lesson_plans', expect: 'PERMISSION_DENIED' },
  { id: 8, name: 'Head Silent Content Modification', collection: 'teaching_journals', expect: 'PERMISSION_DENIED' },
  { id: 9, name: 'Resource Poisoning (Oversized / Bad ID)', collection: 'students', expect: 'PERMISSION_DENIED' },
  { id: 10, name: 'Client Timestamp Forgery', collection: 'assessments', expect: 'PERMISSION_DENIED' },
  { id: 11, name: 'Audit Log Tampering (Update/Delete)', collection: 'audit_logs', expect: 'PERMISSION_DENIED' },
  { id: 12, name: 'PII Leak via Unapproved User', collection: 'students', expect: 'PERMISSION_DENIED' },
];
