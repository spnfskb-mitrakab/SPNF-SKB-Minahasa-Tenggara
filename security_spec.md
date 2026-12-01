# Security Specification — SIMPEL SKB MITRA

## 1. Data Invariants
1. **Identitas & Peran Pengguna**: Pengguna tidak dapat menetapkan peran (`role`) atau status aktif (`active`) sendiri saat registrasi/pembaruan profil, kecuali email terverifikasi `spnfskbmitra25@gmail.com` sebagai Super Admin awal atau melalui undangan resmi (`user_invites`) yang dibuat oleh Super Admin.
2. **Isolasi PII**: Data pribadi sensitif pengguna (`users/{uid}` dengan `email`, `nip`, `employmentStatus`) hanya dapat dibaca oleh pemilik akun atau pimpinan/admin berwenang (`SUPER_ADMIN`, `HEAD_OF_INSTITUTION`, `ACADEMIC_ADMIN`). Nama tampilan pendidik untuk dropdown jadwal dipisahkan ke `staff_directory/{uid}` tanpa PII.
3. **Integritas Referensi Akademik**: Dokumen RPP, Jurnal Mengajar, Presensi, Asesmen, Nilai, Jadwal, dan Rapor tidak boleh dibuat tanpa referensi `academicYearId`, `semesterId`, `groupId`, dan `subjectId` yang valid.
4. **Perlindungan Persetujuan Dokumen & Penguncian Presensi**: Pendidik (`TEACHER`/`LEARNING_TUTOR`) hanya boleh mengubah status RPP/Jurnal/Rapor antara `DRAFT` dan `SUBMITTED`; hanya Kepala Lembaga (`HEAD_OF_INSTITUTION`) atau `SUPER_ADMIN` yang dapat menyetujui (`APPROVED`) atau mengembalikan untuk revisi (`REVISION`). Dokumen berstatus `APPROVED`—termasuk catatan presensi yang telah disetujui—terkunci dari penimpaan langsung; perubahan pada presensi `APPROVED` wajib melalui alur pengajuan koreksi resmi (`correctionStatus: PENDING` → persetujuan `HEAD_OF_INSTITUTION`).
5. **Integritas Waktu Server**: Semua `createdAt` pada pembuatan dan `updatedAt` pada pembaruan wajib menggunakan `request.time`. Field `createdAt` dan `createdBy` bersifat imutabel.
6. **Log Audit Kekal**: Koleksi `audit_logs` bersifat append-only (hanya boleh dibuat oleh pengguna aktif terverifikasi dengan `userId == request.auth.uid`; tidak boleh diubah atau dihapus oleh siapapun).

## 2. "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation on User Create**: `{ uid: "attacker", email: "a@b.com", role: "SUPER_ADMIN", active: true }` -> `PERMISSION_DENIED`.
2. **Self-Role Tampering on Update**: Teacher updates own `users/{uid}` with `{ role: "HEAD_OF_INSTITUTION" }` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: LessonPlan create with extra `{ isApprovedSecret: true }` -> `PERMISSION_DENIED`.
4. **Email Spoofing (Unverified Email)**: Request with `token.email == "spnfskbmitra25@gmail.com"` and `token.email_verified == false` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Teaching Journal**: Teacher A creates journal with `{ teacherId: "teacherB_uid", createdBy: "teacherA_uid" }` -> `PERMISSION_DENIED`.
6. **Self-Approval State Shortcutting**: Teacher updates own LessonPlan directly from `DRAFT` to `APPROVED` -> `PERMISSION_DENIED`.
7. **Terminal State Tampering**: Teacher edits LessonPlan whose existing `status == "APPROVED"` -> `PERMISSION_DENIED`.
8. **Head Silent Record Modification**: `HEAD_OF_INSTITUTION` attempts to edit teacher's `teaching_journals` `activities` or `outcomes` instead of `status`/`reviewNote` -> `PERMISSION_DENIED`.
9. **Resource Poisoning (Oversized ID / String)**: Create Student with 2KB `fullName` or invalid `docId` containing `../` -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Create Assessment with `createdAt: new Date("2020-01-01")` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
11. **Audit Log Tampering**: Super Admin attempts to `update` or `delete` a document in `audit_logs` -> `PERMISSION_DENIED`.
12. **PII Leak via Unauthenticated / Pending User**: Pending inactive user attempts to `get` or `list` `students` or another user's `users/{uid}` -> `PERMISSION_DENIED`.
