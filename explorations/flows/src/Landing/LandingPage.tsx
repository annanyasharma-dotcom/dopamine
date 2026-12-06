import { useEffect, useRef, useState } from 'react';
import { Accordion } from '@ds/components/Accordion';
import { Badge } from '@ds/components/Badge';
import { Banner } from '@ds/components/Banner';
import { Button } from '@ds/components/Button';
import { Chip } from '@ds/components/Chip';
import { CompoundButton } from '@ds/components/CompoundButton';
import { Divider } from '@ds/components/Divider';
import { Footer } from '@ds/components/Footer';
import { Grid, GridItem } from '@ds/components/Grid';
import { Hooman, type HoomanName } from '@ds/components/Hooman';
import { Icon } from '@ds/components/Icon';
import { Illustration, type IllustrationName } from '@ds/components/Illustration';
import { InfoBanner } from '@ds/components/InfoBanner';
import { ListItem } from '@ds/components/ListItem';
import { Logo } from '@ds/components/Logo';
import { Rating } from '@ds/components/Rating';
import { Search } from '@ds/components/Search';
import { SkuCard } from '@ds/components/SkuCard';
import { Toast, type ToastType } from '@ds/components/Toast';
import { Widget } from '@ds/components/Widget';
import { inr, packImage, pctOff, products } from '../Shop/products';
import './Landing.css';

export interface LandingPageProps {
  /** Scroll the page to this section on open (screen gallery). */
  initialSection?: 'top' | 'services' | 'bestsellers' | 'reviews' | 'faq';
  /** Called by "Log in" and "Order now" so the presentation can hand off to the sign-in flow. */
  onSignIn?: () => void;
}

const services: { title: string; text: string; hooman: HoomanName; tint: string }[] = [
  { title: 'Medicines', text: 'Up to 25% off', hooman: 'pharmacist-standing-with-medicine', tint: 'coral' },
  { title: 'Lab tests', text: 'Sample pick-up at home', hooman: 'phlebotomist-home-visit', tint: 'blue' },
  { title: 'Consult doctors', text: 'Starts at ₹199', hooman: 'doctor-with-stethoscope', tint: 'green' },
  { title: 'Ayurveda & wellness', text: 'Vitamins, protein, more', hooman: 'doctor-with-meds', tint: 'mauve' },
];

const categories: { title: string; illustration: IllustrationName }[] = [
  { title: 'Medicines', illustration: 'meds' },
  { title: 'Lab tests', illustration: 'labs' },
  { title: 'Offers', illustration: 'discount-blue' },
  { title: 'Records', illustration: 'documents' },
  { title: 'Wallet', illustration: 'coins' },
  { title: 'Home visit', illustration: 'phlebo-bag' },
];

const steps: { title: string; text: string; illustration: IllustrationName }[] = [
  { title: 'Search or upload', text: 'Find it or upload an Rx', illustration: 'documents' },
  { title: 'Pharmacist checks it', text: 'Every order is verified', illustration: 'meds' },
  { title: 'Delivered to your door', text: 'In as little as 30 mins', illustration: 'delivery-box' },
];

const reviews = [
  { name: 'Priya S.', city: 'Pune', rating: 5, text: 'Ordered my father’s monthly medicines in two taps. They arrived the same evening, well packed.' },
  { name: 'Rahul M.', city: 'Delhi', rating: 4.5, text: 'Booked a full body checkup. The phlebotomist came at 7 am sharp and reports were in the app by night.' },
  { name: 'Ananya K.', city: 'Bengaluru', rating: 4, text: 'Doctor consult on chat was quick, and the prescription went straight into my cart.' },
];

const faqs = [
  { q: 'Is it safe to buy medicines online here?', a: 'Every order is checked by a licensed pharmacist, and medicines come from verified, licensed sellers with a full batch and expiry record.' },
  { q: 'Do I need a prescription?', a: 'Only for prescription (Rx) medicines. Upload a photo of it while ordering, or consult one of our doctors online to get one.' },
  { q: 'How fast is delivery?', a: 'Many pin codes get delivery in 30 minutes to a few hours. Everywhere else, orders usually arrive in 1 to 3 days.' },
  { q: 'Can I return a medicine?', a: 'Yes. Unopened, undamaged items can be returned within 7 days of delivery, except products marked non-returnable.' },
];

const searches = ['Paracetamol', 'Vitamin C', 'Thermometer', 'Whey protein', 'ORS'];
const bestIds = ['paracetamol', 'vitc', 'omega3', 'ors', 'whey'];

export function LandingPage({ initialSection = 'top', onSignIn }: LandingPageProps) {
  const scrollRef = useRef<HTMLElement>(null);
  const sections = useRef<Record<string, HTMLElement | null>>({});
  const [query, setQuery] = useState('');
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const [scrolled, setScrolled] = useState(false);
  const [toast, setToast] = useState<{ label: string; type: ToastType; id: number } | null>(null);
  const bestsellers = products.filter((p) => bestIds.includes(p.id));

  const say = (label: string, type: ToastType = 'info') => setToast({ label, type, id: Date.now() });
  const signIn = () => (onSignIn ? onSignIn() : say('Log in to continue: sign-in is in the OTP tab'));
  const jump = (id: string) => sections.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const mark = (id: string) => (el: HTMLElement | null) => {
    sections.current[id] = el;
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (initialSection === 'top') return;
    const el = sections.current[initialSection];
    const box = scrollRef.current;
    if (el && box) box.scrollTop = el.offsetTop - 56;
  }, [initialSection]);

  return (
    <div className="dp-landing">
      <header className={`dp-landing__bar${scrolled ? ' is-scrolled' : ''}`}>
        <Logo colour="brand" className="dp-landing__logo" />
        <div className="dp-landing__bar-actions">
          <Button variant="ghost" size="sm" leftIcon={false} rightIcon={false} onClick={signIn}>
            Log in
          </Button>
          <Button variant="black" size="sm" leftIcon={false} rightIcon={false} onClick={() => jump('app')}>
            Get app
          </Button>
        </div>
      </header>

      <main ref={scrollRef} className="dp-landing__scroll" onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 8)}>
        {/* Hero */}
        <section className="dp-landing__hero">
          <Badge colour="green">Trusted by millions of Indian families</Badge>
          <h1 className="text-h2-bold dp-landing__headline">
            Your health, <span>sorted</span> in one app
          </h1>
          <p className="text-body-base-regular dp-landing__muted">
            Medicines, lab tests and doctor consultations, delivered to your doorstep.
          </p>
          <form
            className="dp-landing__search"
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim()) say(`Showing results for “${query.trim()}”. Log in to order`);
            }}
          >
            <Search placeholder="Search medicines, tests, brands" value={query} onChange={(e) => setQuery(e.target.value)} />
          </form>
          <div className="dp-landing__chips" aria-label="Popular searches">
            {searches.map((s) => (
              <Chip key={s} leftIcon={false} onClick={() => setQuery(s)}>
                {s}
              </Chip>
            ))}
          </div>
          <div className="dp-landing__hero-foot">
            <div className="dp-landing__promise">
              <p className="text-h3-bold">30 min</p>
              <p className="text-label-sm-semibold dp-landing__muted">medicine delivery in select cities</p>
              <span className="dp-landing__live text-caption-sm-medium">
                <i aria-hidden /> Delivering now
              </span>
            </div>
            <div className="dp-landing__hero-art" aria-hidden>
              <Hooman name="delivery-bike" height={164} />
            </div>
          </div>
        </section>

        {/* Proof */}
        <section className="dp-landing__stats" aria-label="Why people choose TATA 1mg">
          {[
            ['1L+', 'products in stock'],
            ['2,000+', 'lab tests at home'],
            ['4.6★', 'app rating'],
          ].map(([n, l]) => (
            <div key={n}>
              <p className="text-h5-bold">{n}</p>
              <p className="text-caption-base-regular dp-landing__muted">{l}</p>
            </div>
          ))}
        </section>

        {/* Quick categories */}
        <div className="dp-landing__cats">
          <Grid className="dp-landing__grid">
            {categories.map((c) => (
              <GridItem key={c.title} title={c.title} onClick={() => (c.title === 'Offers' ? jump('offers') : jump('services'))}>
                <Illustration name={c.illustration} size={40} />
              </GridItem>
            ))}
          </Grid>
        </div>

        {/* Services */}
        <section ref={mark('services')} className="dp-landing__section">
          <Widget title="Everything for your health" subtitle="One account, every service" chevron={false}>
            <div className="dp-landing__services">
              {services.map((s) => (
                <button key={s.title} type="button" className={`dp-landing__service dp-landing__service--${s.tint}`} onClick={signIn}>
                  <span className="dp-landing__service-copy">
                    <span className="text-label-base-bold dp-landing__service-title">
                      {s.title} <Icon name="chevron-right-bold" size={14} color="currentColor" />
                    </span>
                    <span className="text-caption-base-regular dp-landing__muted">{s.text}</span>
                  </span>
                  <span className="dp-landing__service-art" aria-hidden>
                    <Hooman name={s.hooman} height={96} />
                  </span>
                </button>
              ))}
            </div>
          </Widget>
        </section>

        {/* Prescription */}
        <div className="dp-landing__rx">
          <div>
            <p className="text-label-base-bold">Order with a prescription</p>
            <p className="text-caption-base-regular dp-landing__muted">Upload a photo, we’ll do the rest</p>
          </div>
          <CompoundButton label="Upload" onClick={signIn}>
            Prescription
          </CompoundButton>
        </div>

        {/* Offers */}
        <section ref={mark('offers')} className="dp-landing__section">
          <Widget title="Offers for you" chevron={false}>
            <div className="dp-landing__rail dp-landing__rail--banners">
              <Banner
                colour="brand"
                title="20% off first order"
                subtitle="Code FIRST20"
                cta="Order now"
                onCtaClick={signIn}
                image={<Hooman name="pharmacist-with-coupon" height={128} />}
              />
              <Banner
                colour="blue"
                title="Full body checkup"
                subtitle="80+ tests at ₹999"
                cta="Book now"
                onCtaClick={signIn}
                image={<Hooman name="phlebotomist-home-visit-senior" height={128} />}
              />
              <Banner
                colour="green"
                title="Doctor in 10 mins"
                subtitle="Chat, audio or video"
                cta="Consult"
                onCtaClick={signIn}
                image={<Hooman name="doctor-with-patient" height={128} />}
              />
            </div>
          </Widget>
        </section>

        <div className="dp-landing__pad">
          <InfoBanner onClick={signIn}>Free delivery on your first order above ₹299</InfoBanner>
        </div>

        {/* Bestsellers */}
        <section ref={mark('bestsellers')} className="dp-landing__section">
          <Widget title="Bestsellers" subtitle="Most ordered this week" onChevronClick={signIn} chevronLabel="See all bestsellers">
            <div className="dp-landing__rail">
              {bestsellers.map((p) => (
                <SkuCard
                  key={p.id}
                  name={p.name}
                  quantity={p.quantity}
                  imageSrc={packImage(p)}
                  imageAlt=""
                  tag={p.tag ?? false}
                  deliveryTime="30 mins"
                  rating={p.rating}
                  ratingCount={p.ratingCount}
                  price={inr(p.price)}
                  mrp={p.mrp > p.price ? inr(p.mrp) : undefined}
                  discount={p.mrp > p.price ? `${pctOff(p)}% off` : undefined}
                  added={!!added[p.id]}
                  onAdd={() => {
                    setAdded((a) => ({ ...a, [p.id]: true }));
                    say(`${p.name} saved. Log in to check out`, 'success');
                  }}
                  onAddedClick={signIn}
                />
              ))}
            </div>
          </Widget>
        </section>

        {/* How it works */}
        <section className="dp-landing__section">
          <Widget title="How it works" chevron={false}>
            <div className="dp-landing__steps">
              {steps.map((s, i) => (
                <ListItem
                  key={s.title}
                  title={`${i + 1}. ${s.title}`}
                  subtitle={s.text}
                  media={<Illustration name={s.illustration} size={40} />}
                  chevron={false}
                />
              ))}
            </div>
          </Widget>
        </section>

        {/* Trust */}
        <section className="dp-landing__trust">
          <Hooman name="pharmacist-verifying-prescription" height={104} />
          <div>
            <p className="text-h5-bold">100% genuine, always</p>
            <ul className="dp-landing__ticks text-body-sm-regular">
              {['Licensed pharmacies only', 'Pharmacist-checked orders', 'Easy 7-day returns'].map((t) => (
                <li key={t}>
                  <Icon name="check-bold" size={16} color="var(--icon-success-base)" /> {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Reviews */}
        <section ref={mark('reviews')} className="dp-landing__section">
          <Widget title="Loved by customers" chevron={false}>
            <div className="dp-landing__rail">
              {reviews.map((r) => (
                <figure key={r.name} className="dp-landing__review">
                  <Rating value={r.rating} type={r.rating >= 4 ? 'good' : 'avg'} />
                  <blockquote className="text-body-sm-regular">“{r.text}”</blockquote>
                  <figcaption className="text-label-sm-semibold">
                    {r.name} <span className="dp-landing__muted">· {r.city}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </Widget>
        </section>

        {/* App download */}
        <section ref={mark('app')} className="dp-landing__app">
          <Logo inverse />
          <p className="text-h4-bold">Get ₹100 off on the app</p>
          <p className="text-body-sm-regular dp-landing__app-sub">Reorder in one tap, track deliveries live and keep every health record in one place.</p>
          <div className="dp-landing__app-cta">
            <Button variant="inverse" size="sm" leftIcon={false} rightIcon={false} onClick={() => say('Opens the Play Store on Android')}>
              Google Play
            </Button>
            <Button variant="inverse" size="sm" leftIcon={false} rightIcon={false} onClick={() => say('Opens the App Store on iPhone')}>
              App Store
            </Button>
          </div>
          <div className="dp-landing__app-art" aria-hidden>
            <Hooman name="delivery-thumbs-up" height={128} />
          </div>
        </section>

        {/* FAQ */}
        <section ref={mark('faq')} className="dp-landing__section dp-landing__faq">
          <h2 className="text-h5-bold">Questions, answered</h2>
          {faqs.map((f, i) => (
            <div key={f.q}>
              {i > 0 && <Divider />}
              <Accordion title={f.q} defaultExpanded={i === 0}>
                {f.a}
              </Accordion>
            </div>
          ))}
        </section>

        <div className="dp-landing__help">
          <Icon name="phone-telephone-regular" size={20} color="currentColor" />
          <p className="text-body-sm-regular">
            Need help? Call <b>1800 000 0000</b>, 8 am to 10 pm
          </p>
        </div>

        <Footer />
      </main>

      <div className="dp-landing__sticky">
        <Button variant="brand" size="lg" leftIcon={false} rightIcon={false} onClick={signIn}>
          Order medicines
        </Button>
      </div>

      {toast && (
        <div key={toast.id} className="dp-landing__toast">
          <Toast type={toast.type} label={toast.label} onDismiss={() => setToast(null)} />
        </div>
      )}
    </div>
  );
}

export default LandingPage;
