import { StrictMode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@ds/tokens/fonts.css';
import '@ds/tokens/tokens.css';
import { SignInFlow, type SignInFlowProps } from './src/SignIn/SignInFlow';
import { ShopFlow, type ShopFlowProps } from './src/Shop/ShopFlow';
import { EmailLoginFlow, type EmailLoginFlowProps } from './src/EmailLogin/EmailLoginFlow';
import { LandingPage, type LandingPageProps } from './src/Landing/LandingPage';
import { Button } from '@ds/components/Button';
import './showcase.css';
import './mobile-type.css';
import './presentation.css';
import logo from './assets/dopamine-spike.png';
import { Inspector } from './inspector';

const cart = { vitc: 1, paracetamol: 2, azithro: 1 };
type Screen = { title: string; note: string } & (
  | { signin: SignInFlowProps }
  | { shop: ShopFlowProps }
  | { login: EmailLoginFlowProps }
  | { landing: LandingPageProps }
);
const groups: { name: string; screens: Screen[] }[] = [
  {
    name: 'Landing page (logged out)',
    screens: [
      { title: 'Landing: hero', note: 'Logo, Badge, Search, Chip, Hooman, stats, Grid, sticky Button', landing: {} },
      { title: 'Landing: services', note: 'Widget, Hooman service cards, CompoundButton, Banner rail', landing: { initialSection: 'services' } },
      { title: 'Landing: bestsellers', note: 'SkuCard rail, ListItem steps, trust panel', landing: { initialSection: 'bestsellers' } },
      { title: 'Landing: reviews and app', note: 'Rating cards, Logo inverse, app download', landing: { initialSection: 'reviews' } },
      { title: 'Landing: FAQ', note: 'Accordion, Divider, Footer', landing: { initialSection: 'faq' } },
    ],
  },
  {
    name: 'Email login (Ocula-inspired)',
    screens: [
      { title: 'Splash', note: 'Logo inverse, expanding rings', login: { still: true } },
      { title: 'Onboarding 1', note: 'Hooman on patterned panel, round next button', login: { initialStep: 'onboarding' } },
      { title: 'Onboarding 3', note: 'Last slide swaps to Get started', login: { initialStep: 'onboarding', initialSlide: 2 } },
      { title: 'Log in', note: 'InputField, show/hide password, OTP fallback', login: { initialStep: 'login' } },
      { title: 'Log in error', note: 'Inline alert with shake', login: { initialStep: 'login', initialEmail: 'ananya@example.com', initialPassword: 'wrongpass', initialError: true } },
      { title: 'Sign up', note: 'Password strength, Checkbox terms', login: { initialStep: 'signup', initialEmail: 'ananya@example.com', initialPassword: 'Health@2026' } },
      { title: 'Reset password', note: 'Forgot-password entry', login: { initialStep: 'forgot' } },
      { title: 'Link sent', note: 'Hooman delivery-with-box', login: { initialStep: 'sent', initialEmail: 'ananya@example.com' } },
      { title: 'Loading', note: 'Hands off to the shop home', login: { initialStep: 'loading', still: true } },
    ],
  },
  {
    name: 'Mobile OTP sign in',
    screens: [
      { title: 'Sign in', note: 'Phone-first entry, WhatsApp opt-in, email fallback', signin: {} },
      { title: 'Invalid number', note: 'InputField status="error"', signin: { initialPhone: '12345', initialPhoneError: true } },
      { title: 'Email', note: 'Passwordless email path', signin: { initialStep: 'email', initialEmail: 'ananya@example.com' } },
      { title: 'Verify OTP', note: 'OtpField 4-digit, resend countdown', signin: { initialStep: 'otp', initialPhone: '9876543210' } },
      { title: 'Wrong code', note: 'OtpField status="error"', signin: { initialStep: 'otp', initialPhone: '9876543210', initialCode: '4821', initialOtpError: true } },
      { title: 'Signed in', note: 'Hooman delivery-thumbs-up', signin: { initialStep: 'success' } },
    ],
  },
  {
    name: 'Home',
    screens: [
      { title: 'Home', note: 'Header, Search, Grid, CompoundButton, Banner, InfoBanner, Widget + SkuCard', shop: { initialRoute: 'home' } },
      { title: 'Home with cart', note: 'SkuCard added state, cart badge, view-cart bar', shop: { initialRoute: 'home', initialCart: { vitc: 1, ors: 2 } } },
    ],
  },
  {
    name: 'Product page',
    screens: [
      { title: 'Product page', note: 'Tag, Rating, Badge, SpecialButton, InfoBanner, Accordion', shop: { initialRoute: 'product', initialProduct: 'vitc' } },
      { title: 'Rx product, in cart', note: 'Prescription notice, QuantityDropdown + Go to cart', shop: { initialRoute: 'product', initialProduct: 'azithro', initialCart: { azithro: 1 } } },
    ],
  },
  {
    name: 'Cart and checkout',
    screens: [
      { title: 'Cart', note: 'Prescription needed blocks checkout', shop: { initialRoute: 'cart', initialCart: cart } },
      { title: 'Apply coupon', note: 'BottomSheet + Radio', shop: { initialRoute: 'cart', initialCart: cart, initialCouponSheet: true } },
      { title: 'Ready to pay', note: 'Coupon applied, prescription uploaded', shop: { initialRoute: 'cart', initialCart: cart, initialCoupon: 'FIRST20', initialRxUploaded: true } },
      { title: 'Empty cart', note: 'Hooman delivery-confused', shop: { initialRoute: 'cart' } },
      { title: 'Order placed', note: 'Hooman delivery-bike', shop: { initialRoute: 'placed' } },
    ],
  },
];

/** Parses "rgb(r, g, b)" / "rgba(r, g, b, a)" into [r, g, b, a]. */
function parseRgb(c: string): [number, number, number, number] | null {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, a = '1'] = m[1].split(/[\s,/]+/).filter(Boolean);
  return [Number(r), Number(g), Number(b), Number(a)];
}

/** The colour actually painted at the top of the screen: composites backgrounds from the top element down to the first opaque one. */
function colourAtTop(screen: HTMLElement): [number, number, number] {
  const r = screen.getBoundingClientRect();
  let el = document.elementFromPoint(r.left + r.width / 2, r.top + 1) as HTMLElement | null;
  if (!el || !screen.contains(el)) el = screen;
  const layers: [number, number, number, number][] = [];
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const style = getComputedStyle(n);
    // A gradient background (e.g. the sign-in hero) paints its first colour stop at the top edge.
    const grad = style.backgroundImage.includes('gradient') ? parseRgb(style.backgroundImage) : null;
    const c = grad && grad[3] > 0 ? grad : parseRgb(style.backgroundColor);
    if (c && c[3] > 0) layers.push(c);
    if ((c && c[3] >= 1) || n === screen.parentElement) break;
  }
  let out: [number, number, number] = [255, 255, 255];
  for (const [cr, cg, cb, a] of layers.reverse()) out = [cr * a + out[0] * (1 - a), cg * a + out[1] * (1 - a), cb * a + out[2] * (1 - a)];
  return out;
}

function Phone({ children }: { children: React.ReactNode }) {
  const screenRef = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ bg: string; dark: boolean }>({ bg: 'rgb(255, 255, 255)', dark: false });

  // Status bar follows whatever the current screen paints at its top edge (splash, sheets, headers…).
  useEffect(() => {
    let raf = 0;
    const update = () => {
      const screen = screenRef.current;
      if (!screen) return;
      const [r, g, b] = colourAtTop(screen);
      const bg = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
      const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 140;
      setBar((prev) => (prev.bg === bg && prev.dark === dark ? prev : { bg, dark }));
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    const mo = new MutationObserver(schedule);
    if (screenRef.current) mo.observe(screenRef.current, { subtree: true, childList: true, attributes: true });
    const timer = window.setInterval(schedule, 300); // catches CSS animations/transitions
    schedule();
    return () => {
      mo.disconnect();
      clearInterval(timer);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="sc-phone">
      <div className={`sc-phone__status${bar.dark ? ' sc-phone__status--dark' : ''}`} style={{ background: bar.bg }} aria-hidden>
        <span>9:41</span>
        <span className="sc-phone__notch" />
        <span>●●● ▮</span>
      </div>
      <div ref={screenRef} className="sc-phone__screen">{children}</div>
    </div>
  );
}

const PHONE_W = 360;
const PHONE_H = 760;

/** Scales the 360×760 phone down so it always fits the space left in the viewport. */
function FitPhone({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setScale(Math.max(0.3, Math.min(1, width / PHONE_W, height / PHONE_H)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="pr__stage">
      <div style={{ width: PHONE_W * scale, height: PHONE_H * scale }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          <Phone>{children}</Phone>
        </div>
      </div>
    </div>
  );
}

function LoginJourney() {
  const [stage, setStage] = useState<'login' | 'phone' | 'shop'>('login');
  if (stage === 'shop') return <ShopFlow initialRoute="home" />;
  if (stage === 'phone') return <ShopFlow initialRoute="signin" />;
  return <EmailLoginFlow onDone={() => setStage('shop')} onUsePhone={() => setStage('phone')} />;
}

function LandingJourney() {
  const [signIn, setSignIn] = useState(false);
  return signIn ? <ShopFlow initialRoute="signin" /> : <LandingPage onSignIn={() => setSignIn(true)} />;
}

const allScreens = groups.flatMap((g) => g.screens.map((s) => ({ ...s, group: g.name })));

function renderScreen(s: Screen) {
  if ('landing' in s) return <LandingPage {...s.landing} />;
  return 'signin' in s ? <SignInFlow {...s.signin} /> : 'login' in s ? <EmailLoginFlow {...s.login} /> : <ShopFlow {...s.shop} />;
}

type View = 'landing' | 'login' | 'otp' | 'screens';
const tabs: { id: View; label: string }[] = [
  { id: 'landing', label: 'Landing' },
  { id: 'login', label: 'Email login' },
  { id: 'otp', label: 'OTP' },
  { id: 'screens', label: 'All screens' },
];

function App() {
  const [view, setView] = useState<View>('landing');
  const [run, setRun] = useState(0);
  const [index, setIndex] = useState(0);
  const total = allScreens.length;
  const go = (d: number) => setIndex((i) => (i + d + total) % total);
  const current = allScreens[index];

  // Arrow keys step through "All screens" (ignored while typing inside the phone).
  useEffect(() => {
    if (view !== 'screens') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="pr">
      <aside className="pr__side">
        <a className="pr__logo-link" href="../" title="Open the Dopamine Storybook">
          <img className="pr__logo" src={logo} alt="Dopamine spike: open Storybook" />
        </a>
        <div className="pr__tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={view === t.id} className="text-label-base-medium" onClick={() => setView(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        {view === 'landing' && (
          <div className="pr__copy">
            <h1 className="text-h5-bold">TATA 1mg landing page</h1>
            <p className="text-body-base-regular">
              The logged-out mobile web landing page: hero search, services, offers, bestsellers, trust, reviews, app download
              and FAQ. Built only from Dopamine components and tokens.
            </p>
            <ol className="text-body-sm-regular">
              <li>Scroll: the top bar turns white once you leave the hero.</li>
              <li>Tap a popular search chip, or a category to jump down.</li>
              <li>Add a bestseller, open an FAQ.</li>
              <li><b>Log in</b> or <b>Order medicines</b> hands off to OTP sign in.</li>
            </ol>
          </div>
        )}

        {view === 'login' && (
          <div className="pr__copy">
            <h1 className="text-h5-bold">Email login</h1>
            <p className="text-body-base-regular">
              Splash with expanding rings, an illustrated onboarding carousel, then a bold log in screen. Built only from Dopamine
              components and tokens.
            </p>
            <ol className="text-body-sm-regular">
              <li>Swipe or tap the arrow through onboarding.</li>
              <li>Log in with your email and password.</li>
              <li>Try <b>Forgot your password?</b> and <b>Sign up</b>.</li>
              <li>After login you land on the shop home.</li>
            </ol>
          </div>
        )}

        {view === 'otp' && (
          <div className="pr__copy">
            <h1 className="text-h5-bold">Mobile OTP and shopping</h1>
            <p className="text-body-base-regular">
              Phone-first sign in, then home → product page → cart → order placed. Products and prices are sample data.
            </p>
            <ol className="text-body-sm-regular">
              <li>Sign in with a mobile number and OTP, or <b>Skip</b>.</li>
              <li>Add a bestseller or open a product page.</li>
              <li>Add the Azithromycin (Rx) to see the prescription step.</li>
              <li>In the cart, apply a coupon and place the order.</li>
            </ol>
          </div>
        )}

        {view === 'screens' && (
          <div className="pr__copy">
            <p className="pr__eyebrow text-label-sm-semibold">{current.group}</p>
            <h1 className="text-h5-bold">{current.title}</h1>
            <p className="text-body-base-regular">{current.note}</p>
            <p className="pr__count text-label-base-bold">
              {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
            </p>
            <div className="pr__nav">
              <Button variant="outline" size="sm" leftIcon={false} rightIcon={false} onClick={() => go(-1)} aria-label="Previous screen">
                ← Prev
              </Button>
              <Button variant="black" size="sm" leftIcon={false} rightIcon={false} onClick={() => go(1)} aria-label="Next screen">
                Next →
              </Button>
            </div>
            <p className="text-caption-base-regular pr__hint">Use ← → keys to step through.</p>
          </div>
        )}

        {view !== 'screens' && (
          <button className="pr__restart text-label-sm-semibold" onClick={() => setRun((r) => r + 1)}>
            ↺ Restart
          </button>
        )}
      </aside>

      <main className="pr__center">
        <FitPhone>
          {view === 'landing' ? (
            <LandingJourney key={`landing-${run}`} />
          ) : view === 'login' ? (
            <LoginJourney key={`login-${run}`} />
          ) : view === 'otp' ? (
            <ShopFlow key={`otp-${run}`} />
          ) : (
            <div key={`screen-${index}`} className="pr__screen">{renderScreen(current)}</div>
          )}
        </FitPhone>
      </main>

      <aside className="pr__inspect">
        <Inspector />
      </aside>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
