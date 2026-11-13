<div dir="rtl" lang="fa" style="font-family: Vazirmatn, Vazir, sans-serif; text-align: right;">

# بخش چهاردهم: پایگاه داده و ساختار اطلاعات

## ۴۴. اصول طراحی دیتابیس

ساختار دیتابیس باید نرمال‌سازی شده، قابل توسعه و دارای ارتباطات مشخص باشد.

از ایجاد یک جدول بزرگ برای تمام نقش‌ها خودداری کن.

### جداول اصلی پیشنهادی

هویت و کاربران:

- `users`
- `user_profiles`
- `roles`
- `permissions`
- `user_roles`
- `user_sessions`
- `otp_requests`
- `user_documents`
- `user_verifications`

اطلاعات پایه:

- `sports`
- `provinces`
- `cities`

مربی و هنرجو:

- `instructor_profiles`
- `student_profiles`
- `instructor_students`
- `training_plans`
- `training_sessions`
- `training_reports`

باشگاه و سازمان:

- `clubs`
- `club_profiles`
- `club_instructors`
- `club_students`
- `organizations`
- `organization_members`

کلوب و داوری:

- `professional_clubs`
- `club_requirements`
- `certification_applications`
- `certification_videos`
- `reviewers`
- `reviewer_assignments`
- `certification_reviews`
- `certification_status_history`
- `certificates`
- `certificate_verifications`

فروشگاه:

- `product_categories`
- `products`
- `product_images`
- `sellers`
- `shopping_carts`
- `cart_items`
- `addresses`
- `orders`
- `order_items`
- `payments`
- `refunds`
- `shipments`

مالی:

- `financial_transactions`
- `commissions`
- `referral_rewards`
- `reviewer_rewards`
- `seller_balances`
- `payouts`
- `payout_items`

محتوا و ارتباطات:

- `posts`
- `post_categories`
- `advertisements`
- `forum_categories`
- `forum_topics`
- `forum_posts`
- `forum_likes`
- `support_tickets`
- `support_messages`
- `faq_items`
- `notifications`
- `notification_preferences`

مدیریت:

- `admin_activity_logs`
- `system_settings`
- `audit_logs`

این فهرست، مدل اولیه منطقی است. ساختار نهایی باید پس از بررسی دیتابیس موجود طراحی شود.

## ۴۵. الزامات دیتابیس

- کلید اصلی و خارجی استاندارد.
- Unique Constraints.
- Index مناسب.
- تراکنش‌های مالی اتمیک.
- جلوگیری از رکورد تکراری.
- تاریخچه تغییر وضعیت‌ها.
- Soft Delete در موارد مناسب.
- Migration قابل بازگشت.
- کنترل دسترسی اطلاعات حساس.

مبالغ مالی باید با نوع عدد صحیح و با واحد پول مشخص ذخیره شوند. واحد ذخیره‌سازی و تبدیل تومان و ریال باید در کل سیستم یکپارچه باشد.

</div>
