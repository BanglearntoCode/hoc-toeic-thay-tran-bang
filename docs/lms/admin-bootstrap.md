# Tài khoản Admin

Chỉ có một Admin, ràng buộc ở database. Không có nút nào trên website cấp được quyền này.

## Cấp lần đầu

1. Đăng nhập một lần bằng Gmail của thầy ở `dang-nhap.html?lms=thu`. Trang sẽ hỏi mã kích hoạt, thầy cứ để đó.
2. Mở [SQL Editor](https://supabase.com/dashboard/project/doxlfaagtwpewdifkcas/sql/new), chạy, thay email của thầy vào:

```sql
select id, email, created_at from auth.users where email = 'EMAIL_CUA_THAY';
```

3. Chép `id` nhận được, rồi chạy:

```sql
select private.bootstrap_admin('ID_VUA_CHEP', 'EMAIL_CUA_THAY');
```

Kết quả đúng là "Đã cấp quyền Admin." Hàm từ chối nếu email không khớp với id, email chưa xác minh, tài khoản không đăng nhập bằng Google, hoặc đã có Admin khác.

4. Tải lại trang, thầy sẽ vào trang quản lý. Mở mục Cài đặt, bật xác thực hai lớp và bật bắt buộc.

## Mất điện thoại có mã 6 số

Chạy trong SQL Editor, rồi đăng nhập và đăng ký lại:

```sql
delete from auth.mfa_factors where user_id = (select user_id from public.user_roles where role = 'admin');
update public.settings set value = 'false' where key = 'require_admin_mfa';
```

## Đổi sang Gmail khác

Đăng nhập Gmail mới một lần, lấy `id` như bước 2, rồi chạy `select private.transfer_admin('ID_CU', 'ID_MOI', 'EMAIL_MOI');`. Việc này được ghi vào nhật ký.

Người nắm tài khoản Supabase có toàn quyền với dữ liệu. Hãy bật xác thực hai lớp cho cả [tài khoản Supabase](https://supabase.com/dashboard/account/security) và Google.
