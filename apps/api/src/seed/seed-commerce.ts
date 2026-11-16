/**
 * Dev seed for wallet, shop and blog (idempotent: fixed idempotency keys, slugs, existence checks).
 * Called from seed.ts after the personas exist; skips wallet data for personas that are missing.
 */
import type { INestApplicationContext } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { UsersService } from '../users/users.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { WithdrawalsService } from '../wallet/withdrawals.service.js';
import { Withdrawal } from '../wallet/withdrawal.schema.js';
import { ProductsService } from '../shop/products.service.js';
import { Product } from '../shop/shop.schema.js';
import { BlogService, BlogPost } from '../blog/blog.module.js';
import type { UserDocument } from '../users/user.schema.js';
import { env } from '../config/env.js';

const PRODUCTS = [
  { slug: 'dobok-competition', title: 'دوبوک مسابقه‌ای تکواندو', category: 'لباس', price: 1_250_000, stock: 24,
    description: 'دوبوک نخی-پلی‌استر سبک، مناسب تمرین و مسابقه. سایزهای ۱۱۰ تا ۲۰۰.' },
  { slug: 'belt-black', title: 'کمربند مشکی گلدوزی‌شده', category: 'لباس', price: 480_000, stock: 40,
    description: 'کمربند پنبه‌ای ضخیم با امکان گلدوزی نام.' },
  { slug: 'hogu-pss', title: 'هوگوی محافظ بدن', category: 'تجهیزات حفاظتی', price: 2_900_000, stock: 8,
    description: 'محافظ بدن دوطرفه آبی و قرمز، مطابق استاندارد مسابقات.' },
  { slug: 'kick-target', title: 'میت ضربه پا (جفتی)', category: 'تجهیزات تمرینی', price: 690_000, stock: 30,
    description: 'میت دولایه برای تمرین سرعت و دقت ضربه.' },
  { slug: 'wushu-shoes', title: 'کفش ووشو', category: 'کفش', price: 1_150_000, stock: 15,
    description: 'کفش سبک با کف لاستیکی نازک برای تالو و ساندا.' },
  { slug: 'skipping-rope', title: 'طناب ورزشی سرعتی', category: 'تجهیزات تمرینی', price: 320_000, stock: 60,
    description: 'طناب بلبرینگی با دسته فوم، قابل تنظیم.' },
];

/** Products of the seeded seller (09120000028, «ورزش‌سرای پارس»). */
const SELLER_PRODUCTS = [
  { slug: 'pars-boxing-gloves', title: 'دستکش بوکس چرمی ۱۲ اونس', category: 'تجهیزات حفاظتی', price: 1_450_000, stock: 12,
    description: 'دستکش چرم طبیعی با لایهٔ فوم سه‌گانه.' },
  { slug: 'pars-shin-guard', title: 'ساق‌بند ووشو', category: 'تجهیزات حفاظتی', price: 560_000, stock: 20,
    description: 'ساق‌بند پارچه‌ای با پد فشرده، سایز S تا XL.' },
  { slug: 'pars-gym-bag', title: 'ساک ورزشی', category: 'لوازم جانبی', price: 780_000, stock: 9,
    description: 'ساک ضدآب با جای کفش جداگانه.' },
];

const POSTS = [
  { slug: 'taekwondo-basics', title: 'پنج تمرین پایه برای شروع تکواندو', category: 'آموزشی', tags: ['تکواندو', 'مبتدی'],
    excerpt: 'اگر تازه تکواندو را شروع کرده‌اید، این پنج تمرین را هر هفته انجام دهید.',
    body: 'گرم کردن، کشش، تمرین ضربه آپ‌چاگی، تمرین گام‌برداری و تمرین تعادل؛ پنج تمرینی که پایه همه پیشرفت‌های بعدی است.' },
  { slug: 'club-180-launch', title: 'آغاز ثبت‌نام کلوب ۱۸۰ درجه‌ای‌ها', category: 'اخبار', tags: ['کلوب ۱۸۰'],
    excerpt: 'نخستین کلوب حرفه‌ای سِکو شروع به کار کرد. ویدئوی خود را بفرستید و گواهی دیجیتال بگیرید.',
    body: 'اعضای کلوب پس از پرداخت هزینه عضویت، ویدئوی اجرای ضربه ۱۸۰ درجه را بارگذاری می‌کنند و پس از بررسی داوران، گواهی با کد یکتا دریافت می‌کنند.' },
  { slug: 'wallet-guide', title: 'راهنمای کیف پول سِکو', category: 'راهنما', tags: ['کیف پول'],
    excerpt: 'شارژ کیف پول، پرداخت شهریه و درخواست برداشت به حساب شبا.',
    body: 'از بخش کیف پول می‌توانید با درگاه زیبال حساب خود را شارژ کنید، شهریه کلاس را بپردازید و درآمد خود را به شبا برداشت کنید.' },
];

const SHEBA = 'IR062960000000100324200001';

export async function seedCommerce(app: INestApplicationContext) {
  const users = app.get(UsersService);
  const wallet = app.get(WalletService);
  const products = app.get(ProductsService);
  const blog = app.get(BlogService);
  const superAdmin = (await users.findByMobile(env().SUPER_ADMIN_MOBILE)) as UserDocument;

  const coach = await users.findByMobile('09120000001');
  const student = await users.findByMobile('09120000011');
  if (coach && student) {
    await wallet.credit(student._id, 2_000_000, {
      kind: 'topup', description: 'شارژ کیف پول از درگاه', idempotencyKey: 'seed:topup:student',
    });
    await wallet.credit(coach._id, 3_200_000, {
      kind: 'tuition_income', description: 'دریافت شهریه مهر', idempotencyKey: 'seed:income:coach',
    });
    await wallet.transfer({
      fromUserId: student._id, toUserId: coach._id, amount: 490_000,
      debitKind: 'tuition_payment', creditKind: 'tuition_income',
      description: 'پرداخت شهریه آبان', creditDescription: 'دریافت شهریه آبان',
      idempotencyKey: 'seed:tuition:aban', ref: { type: 'user', id: coach.id },
    });
    const withdrawals = app.get<Model<Withdrawal>>(getModelToken(Withdrawal.name));
    if (!(await withdrawals.exists({ userId: coach._id }))) {
      await app.get(WithdrawalsService).request(coach, { amount: 500_000, sheba: SHEBA, accountHolder: 'علی رضایی' });
    }
  }

  const productModel = app.get<Model<Product>>(getModelToken(Product.name));
  for (const p of PRODUCTS) {
    if (await productModel.exists({ slug: p.slug })) continue;
    await products.create(superAdmin, { ...p, imageFileIds: [], active: true });
  }

  const seller = await users.findByMobile('09120000028');
  if (seller?.roles.some((r) => r.role === 'seller' && r.status === 'approved')) {
    for (const p of SELLER_PRODUCTS) {
      if (await productModel.exists({ slug: p.slug })) continue;
      await products.create(seller, { ...p, imageFileIds: [], active: true }, seller._id);
    }
  }

  const postModel = app.get<Model<BlogPost>>(getModelToken(BlogPost.name));
  for (const p of POSTS) {
    if (await postModel.exists({ slug: p.slug })) continue;
    await blog.create(superAdmin, { ...p, published: true });
  }
}
