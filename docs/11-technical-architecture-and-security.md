<div dir="rtl" lang="fa" style="font-family: Vazirmatn, Vazir, sans-serif; text-align: right;">

# بخش پانزدهم: معماری فنی

## ۴۶. تکنولوژی‌های پیشنهادی

انتخاب نهایی باید براساس کدبیس موجود انجام شود.

| بخش | تکنولوژی پیشنهادی |
|---|---|
| Frontend | React / Next.js |
| PWA | Web App Manifest + Service Worker |
| Styling | Tailwind CSS |
| Persian UI | RTL + Vazirmatn |
| Backend | NestJS یا Laravel |
| Database | PostgreSQL |
| File Storage | S3 / MinIO |
| Cache | Redis |
| Background Jobs | Queue System |
| SMS | کاوه‌نگار یا ملی‌پیامک |
| Payment | درگاه پرداخت ایرانی |
| Authentication | Secure Session / OTP |
| PDF | Server-side PDF Generator |
| QR Code | QR Generation Library |
| Monitoring | Error Tracking + Logging |

### معماری نرم‌افزار

در شروع، معماری Modular Monolith را در اولویت قرار بده.

ماژول‌ها باید مستقل و دارای مرزهای مشخص باشند تا در آینده، در صورت نیاز واقعی، امکان انتقال بخش‌های پرترافیک به Microservices وجود داشته باشد.

از پیچیده‌سازی زودهنگام معماری خودداری کن.

## ۴۷. الزامات امنیتی

- HTTPS.
- رمزنگاری اطلاعات حساس.
- مدیریت امن رمز عبور.
- OTP امن.
- Rate Limiting.
- محافظت در برابر SQL Injection.
- محافظت در برابر XSS.
- محافظت در برابر CSRF.
- کنترل دسترسی Backend.
- اعتبارسنجی فایل‌ها.
- محدودیت دسترسی به ویدئوها.
- مدیریت امن Secretها.
- ثبت رویدادهای امنیتی.
- پشتیبان‌گیری منظم.
- برنامه بازیابی اطلاعات.

## ۴۸. مدیریت فایل‌ها

فایل‌های هویتی و ویدئوها باید در فضای ذخیره‌سازی خصوصی نگهداری شوند.

الزامات:

- اعتبارسنجی نوع واقعی فایل.
- محدودیت حجم.
- نام‌گذاری امن.
- جلوگیری از اجرای فایل‌های بارگذاری‌شده.
- لینک موقت و امضاشده.
- کنترل دسترسی.
- ثبت اطلاعات فایل.
- حذف امن.
- مدیریت فایل‌های ناقص.

برای ویدئوهای بزرگ، از آپلود مستقیم کنترل‌شده به فضای ذخیره‌سازی و پردازش غیرهم‌زمان استفاده کن.

</div>
