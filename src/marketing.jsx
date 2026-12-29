// Marketing (#/marketing/<tab>): one place for the owner's email, SEO, website and listing links.
// The starting lists below live in the code; anything the owner changes is saved to marketing_items
// (one row per item, keyed by section + key). Custom items the owner adds get a "c-..." key.
import React, { useEffect, useMemo, useState } from 'react';
import { sb, link } from './lib.js';
import { Page } from './owner.jsx';
import { DEMO } from './demo/off.js';

const SITE = 'https://runningwithtoolshandyman.com';
const WPCOM = 'runningwithtoolshandyman.com';

export const MARKETING_TABS = [
  ['email', 'Email'],
  ['seo', 'SEO'],
  ['website', 'Website'],
  ['links', 'Links & listings'],
];

// ---------------- starting lists ----------------
const LINK_STATUS = ['Not started', 'Signed up', 'Live', 'Needs fixing', 'Not using'];
const TODO_STATUS = ['To do', 'Working on it', 'Done', 'Skip'];
const PAGE_STATUS = ['Live', 'Draft', 'Needs work', 'Planned'];
const TOOL_STATUS = ['Using', 'Set up', 'Not set up', 'Not using'];

// Links & listings. signup: where to create or claim the profile. tip: what to do there.
const LINKS = [
  { group: 'Most important', items: [
    { key: 'google', title: 'Google Business Profile', signup: 'https://business.google.com', tip: 'Biggest one for "handyman near me". Fix hours to close at 9pm, add 24-hour emergency service, and link the service pages.', reviews: true },
    { key: 'facebook', title: 'Facebook page', signup: 'https://www.facebook.com/pages/create', tip: 'Business page with the website link, hours and job photos.', reviews: true },
    { key: 'nextdoor', title: 'Nextdoor', signup: 'https://business.nextdoor.com', tip: 'Huge for Lake Wylie and Clover neighborhoods. Ask happy customers to recommend you here.', reviews: true },
    { key: 'instagram', title: 'Instagram', signup: 'https://www.instagram.com/accounts/emailsignup/', tip: 'Before and after photos and short job videos. Put the quote form link in the bio.' },
    { key: 'yelp', title: 'Yelp', signup: 'https://biz.yelp.com', tip: 'Free listing. Ads are optional and not needed to start.', reviews: true },
    { key: 'bbb', title: 'BBB (Better Business Bureau)', signup: 'https://www.bbb.org/get-listed/business', tip: 'Free profile. Accreditation (the A+ badge) is paid and optional.', reviews: true },
  ] },
  { group: 'Home service sites', items: [
    { key: 'angi', title: "Angi (Angie's List)", signup: 'https://www.angi.com/pro', tip: 'Free basic profile. Paid leads start around $200 a month and are optional. One Angi profile also covers HomeAdvisor.', reviews: true },
    { key: 'thumbtack', title: 'Thumbtack', signup: 'https://www.thumbtack.com/pro', tip: 'Free profile. You only pay if you choose to respond to a lead.', reviews: true },
    { key: 'houzz', title: 'Houzz', signup: 'https://www.houzz.com/pro', tip: 'Free basic profile. Good for decks and carpentry photos.', reviews: true },
    { key: 'homeadvisor', title: 'HomeAdvisor', signup: 'https://pro.homeadvisor.com', tip: 'Owned by Angi. The HomeAdvisor membership is a paid yearly plan; the free Angi profile is enough to show up.', reviews: true },
    { key: 'porch', title: 'Porch', signup: 'https://pro.porch.com', tip: 'Free profile on citation lists, but the pro sign-up was not clear on Dec 12. Skip it if it asks for money.' },
    { key: 'bark', title: 'Bark', signup: 'https://www.bark.com', tip: 'Sign up as a professional. Free to join; you buy credits only for leads you want.' },
    { key: 'buildzoom', title: 'BuildZoom', signup: 'https://www.buildzoom.com', tip: 'Free contractor profile. Pulls in permit and license history.' },
  ] },
  { group: 'Maps and directories', items: [
    { key: 'bing', title: 'Bing Places', signup: 'https://www.bingplaces.com', tip: 'Also feeds ChatGPT and Copilot answers. Bing still shows closing at 8 PM.' },
    { key: 'apple', title: 'Apple Business Connect', signup: 'https://businessconnect.apple.com', tip: 'Apple Maps and Siri.' },
    { key: 'mapquest', title: 'MapQuest', signup: 'https://www.mapquest.com/us/south-carolina/running-with-tools-handyman-645575299', tip: 'Already lists you. Check the hours. If the claim button asks for money, skip it; Data Axle and Foursquare update MapQuest for free.' },
    { key: 'birdeye', title: 'Birdeye', signup: 'https://birdeye.com', tip: 'Already lists you, but says closed Monday. Claim it and fix the hours.' },
    { key: 'bestpros', title: 'BestProsInTown', signup: 'https://www.bestprosintown.com', tip: 'Already lists you, but shows Saturday hours. Fix or ask them to update.' },
    { key: 'alignable', title: 'Alignable', signup: 'https://www.alignable.com/clover-sc', tip: 'Active Clover SC small-business group.' },
  ] },
  { group: 'Data suppliers', items: [
    { key: 'dataaxle', title: 'Data Axle', signup: 'https://local-listings.data-axle.com/search', tip: 'Free for 1 to 10 listings. Search, claim, verify. Sends your info out to dozens of smaller sites, maps and car GPS.' },
    { key: 'foursquare', title: 'Foursquare', signup: 'https://business.foursquare.com', tip: 'Free to claim or add. Feeds Apple Maps, Uber and AI search tools. The $20 instant-edit option is optional.' },
  ] },
  { group: 'General directories', items: [
    { key: 'yp', title: 'Yellow Pages (YP.com)', signup: 'https://www.yellowpages.com', tip: 'Free basic listing. The same company runs Superpages. Expect a sales call.' },
    { key: 'manta', title: 'Manta', signup: 'https://www.manta.com/add-your-company', tip: 'Free basic listing.' },
    { key: 'brownbook', title: 'Brownbook', signup: 'https://www.brownbook.net', tip: 'Free add-a-business form.' },
    { key: 'hotfrog', title: 'Hotfrog', signup: 'https://www.hotfrog.com', tip: 'Free basic listing.' },
    { key: 'ezlocal', title: 'EZlocal', signup: 'https://ezlocal.com', tip: 'Free basic listing.' },
    { key: 'showmelocal', title: 'ShowMeLocal', signup: 'https://www.showmelocal.com', tip: 'Free basic listing.' },
    { key: 'chambercom', title: 'ChamberofCommerce.com', signup: 'https://www.chamberofcommerce.com', tip: 'Free basic listing. Not a real chamber, just a directory.' },
    { key: 'merchantcircle', title: 'MerchantCircle', signup: 'https://www.merchantcircle.com', tip: 'Free basic listing.' },
    { key: 'citysquares', title: 'CitySquares', signup: 'https://citysquares.com/add_business', tip: 'Free basic listing.' },
    { key: 'cylex', title: 'Cylex', signup: 'https://www.cylex.us.com', tip: 'Free basic listing.' },
    { key: 'n49', title: 'n49', signup: 'https://www.n49.com', tip: 'Free listing. Paid plans from $10 a month are optional.' },
  ] },
  { group: 'Local groups', items: [
    { key: 'patch', title: 'Patch (Clover)', signup: 'https://patch.com/south-carolina/clover-sc/compose/bizpost', tip: 'Local news site with a business directory. Price not shown before sign-up; skip it if it asks for money.' },
    { key: 'hoa', title: 'HOA and neighborhood newsletters', signup: 'https://www.google.com/search?q=River+Hills+Lake+Wylie+HOA+newsletter', tip: 'River Hills and other Lake Wylie and Clover neighborhoods. Usually free to be listed as a local pro; ask the HOA office.' },
    { key: 'realtor_vendor', title: 'Realtor "preferred vendor" pages', signup: 'https://www.google.com/search?q=Lake+Wylie+realtor+preferred+vendors', tip: 'Free. Fits with the realtor outreach: ask each agent to list you.' },
    { key: 'lw_chamber', title: 'Lake Wylie Chamber of Commerce', signup: 'https://business.lakewyliesc.com', tip: 'Paid membership. Best local fit; one chamber is enough to start.' },
    { key: 'york_chamber', title: 'York County Regional Chamber', signup: 'https://www.yorkcountychamber.com', tip: 'Paid membership.' },
    { key: 'clover_chamber', title: 'Greater Clover Chamber of Commerce', signup: 'https://www.google.com/search?q=Greater+Clover+Chamber+of+Commerce', tip: 'Paid membership.' },
    { key: 'montcross_chamber', title: 'Montcross Area Chamber (Belmont, Cramerton)', signup: 'https://montcrossareachamber.com', tip: 'Paid membership. Covers the NC towns.' },
  ] },
  { group: 'More social', items: [
    { key: 'youtube', title: 'YouTube', signup: 'https://www.youtube.com/create_channel', tip: 'Commercials and how-to clips. Shorts are good for job videos.' },
    { key: 'tiktok', title: 'TikTok', signup: 'https://www.tiktok.com/signup', tip: 'Short job videos.' },
    { key: 'linkedin', title: 'LinkedIn', signup: 'https://www.linkedin.com/company/setup/new/', tip: 'Helps with realtors and property managers.' },
  ] },
];

const SEO_TODOS = [
  { key: 'indexed', title: 'Get the site into Google and Bing', tip: 'A Dec 7 check found 0 pages indexed. Add the site in Google Search Console and Bing Webmaster Tools and submit the sitemap.', url: 'https://search.google.com/search-console' },
  { key: 'hours', title: 'One set of hours everywhere', tip: 'Site says Mon–Fri 8am–9pm. Google says 8 PM, Birdeye says closed Monday, BestProsInTown lists Saturday. Mismatches hurt more than missing links.' },
  { key: 'gbp_emergency', title: 'Say "24-hour emergency service" on Google', tip: 'ChatGPT did not name you for emergency searches because the Google profile does not say it.', url: 'https://business.google.com' },
  { key: 'reviews', title: 'Ask every finished job for a review', tip: 'The app can send review requests after a job (Settings). Goal: pass 50 Google reviews.' },
  { key: 'review_quotes', title: 'Put review quotes and job photos on the site', tip: 'High-end homeowners look for proof: real photos, real quotes, insurance and SC registration.' },
  { key: 'pages', title: 'Publish the deck and emergency pages', tip: 'Drafts are saved on the site: deck-building-repair-lake-wylie and emergency-handyman-lake-wylie.' },
  { key: 'h1', title: 'Give every page one main heading (H1)', tip: 'Inner pages use a smaller heading for the page title.' },
  { key: 'local_number', title: 'Local 803 phone number and a domain email', tip: 'The 314 number reads as St. Louis; a @runningwithtoolshandyman.com or @handymanlakewylie.com address looks more established than Gmail.' },
  { key: 'citations', title: 'Claim the free listings', tip: 'Work through the Links & listings tab, most important first. Skip Localeze (now a paid yearly plan), Yext and paid "list you on 70 sites" services.', href: '#/marketing/links' },
  { key: 'town_pages', title: 'Town pages with real local content', tip: 'Only when there are real jobs and photos from that town (Lake Wylie, Clover, River Hills, Tega Cay).' },
];

const SEO_TOOLS = [
  ['Google Search Console', 'https://search.google.com/search-console'],
  ['Bing Webmaster Tools', 'https://www.bing.com/webmasters'],
  ['Google Business Profile', 'https://business.google.com'],
  ['PageSpeed Insights', `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(SITE + '/')}`],
  ['Is Google showing my pages?', `https://www.google.com/search?q=site%3A${WPCOM}`],
  ['How do I rank for "handyman Lake Wylie"?', 'https://www.google.com/search?q=handyman+lake+wylie+sc'],
];

const DEFAULT_KEYWORDS = [
  'handyman Lake Wylie SC', 'handyman Clover SC', 'deck repair Lake Wylie', 'deck builder Clover SC',
  'emergency handyman Lake Wylie', 'drywall repair Lake Wylie', 'interior painting Lake Wylie',
  'water heater installation Clover SC', 'home inspection repairs Lake Wylie', 'lake house maintenance Lake Wylie',
].join('\n');

const SITE_PAGES = [
  { key: 'home', title: 'Home page', url: SITE + '/', status: 'Live' },
  { key: 'painting', title: 'Painting', url: SITE + '/painting-lake-wylie/', status: 'Live' },
  { key: 'plumbing', title: 'Plumbing', url: SITE + '/plumbing-lake-wylie/', status: 'Live' },
  { key: 'electrical', title: 'Electrical', url: SITE + '/electrical-lake-wylie/', status: 'Live' },
  { key: 'carpentry', title: 'Carpentry', url: SITE + '/carpentry-lake-wylie/', status: 'Live' },
  { key: 'drywall', title: 'Drywall repair', url: SITE + '/drywall-repair-lake-wylie/', status: 'Live' },
  { key: 'decks', title: 'Deck building and repair', url: SITE + '/deck-building-repair-lake-wylie/', status: 'Draft' },
  { key: 'emergency', title: '24-hour emergency handyman', url: SITE + '/emergency-handyman-lake-wylie/', status: 'Draft' },
];

const EMAIL_TOOLS = [
  { key: 'gmail', title: 'Business inbox (Gmail)', url: 'https://mail.google.com', status: 'Using', tip: 'New work requests from the quote form and portal are emailed here.' },
  { key: 'domain_email', title: 'Email on your own domain', url: 'https://workspace.google.com', status: 'Not set up', tip: 'e.g. office@handymanlakewylie.com through Google Workspace (about $7 a month). Needed before cold emailing.' },
  { key: 'resend', title: 'App alert sender (Resend)', url: 'https://resend.com/emails', status: 'Using', tip: 'Sends the app emails from alerts@runningwithtoolshandyman.com.' },
  { key: 'sellbird', title: 'Realtor outreach (Sellbird)', url: 'https://claude.ai/artifact/TTatFiuAGdEqwHHuZBLrvU', status: 'Not set up', tip: 'Plan for emailing Lake Wylie realtors. Needs the domain email and a mailing address for the footer first. Nothing is sent yet.' },
  { key: 'newsletter', title: 'Customer newsletter', url: '', status: 'Not set up', tip: 'A short seasonal email to past customers (gutters in fall, decks in spring). Keep it to 4 a year.' },
];

const TEMPLATES = [
  { key: 't_review', title: 'Ask for a review', subject: 'Thank you from Running With Tools',
    body: 'Hi {name},\n\nThanks for having us out. If you were happy with the work, a quick Google review helps a small local business more than anything:\n\n{review_link}\n\nThank you!\n{business}\n{phone}' },
  { key: 't_followup', title: 'Estimate follow-up', subject: 'Your estimate from Running With Tools',
    body: 'Hi {name},\n\nJust checking in on the estimate we sent. Happy to answer any questions or adjust the scope. You can approve it online from the link in the estimate email, or reply here.\n\n{business}\n{phone}' },
  { key: 't_realtor', title: 'Realtor intro', subject: 'Inspection repairs for your Lake Wylie listings',
    body: 'Hi {name},\n\nI run Running With Tools, a local handyman in Lake Wylie and Clover. Send us an inspection report and we turn it into an itemized repair estimate your client can approve online, usually within a day or two.\n\nUpload a report here: {quote_link}\n\n{business}\n{phone}' },
  { key: 't_seasonal', title: 'Seasonal check-in', subject: 'Getting your home ready for the season',
    body: 'Hi {name},\n\nA quick reminder from {business}: now is a good time for gutters, caulking, deck checks and winterizing outside faucets. Reply or book here and we\'ll get you on the schedule:\n\n{quote_link}\n\n{phone}' },
  { key: 't_thanks', title: 'Thank you after the job', subject: 'Thanks for choosing Running With Tools',
    body: 'Hi {name},\n\nThanks again for trusting us with your home. If anything needs a second look, just reply to this email.\n\nIf a friend or neighbor needs help, they can request a quote here: {quote_link}\n\n{business}\n{phone}' },
];

const WEBSITE_LINKS = [
  ['Open the website', SITE + '/'],
  ['Edit pages (WordPress)', `https://wordpress.com/pages/${WPCOM}`],
  ['Site dashboard', `https://wordpress.com/home/${WPCOM}`],
  ['Visitor stats', `https://wordpress.com/stats/day/${WPCOM}`],
  ['Header menu and footer', `https://wordpress.com/site-editor/${WPCOM}`],
];

// ---------------- data ----------------
const isMissing = (err) => err && (err.code === '42P01' || err.code === 'PGRST205' || /marketing_items/.test(err.message || ''));

function useMarketing() {
  const [state, setState] = useState({ loading: true, missing: false, rows: [], settings: {}, error: '' });
  const load = async () => {
    const [m, s] = await Promise.all([
      sb.from('marketing_items').select('*').order('sort').order('created_at'),
      sb.from('settings').select('business_name, business_phone, business_email, service_area, google_review_url').eq('id', 1).maybeSingle(),
    ]);
    setState({ loading: false, missing: isMissing(m.error), rows: m.error ? [] : (m.data || []), settings: s.data || {}, error: m.error && !isMissing(m.error) ? m.error.message : '' });
  };
  useEffect(() => { load(); }, []);
  const save = async (section, key, patch) => {
    const row = { section, key, ...patch };
    const { error } = await sb.from('marketing_items').upsert(row, { onConflict: 'section,key' });
    if (error) throw new Error(isMissing(error) ? 'The Marketing tab is not switched on in the database yet.' : error.message);
    await load();
  };
  const remove = async (section, key) => {
    const { error } = await sb.from('marketing_items').delete().eq('section', section).eq('key', key);
    if (error) throw new Error(error.message);
    await load();
  };
  return { ...state, save, remove, reload: load };
}

// The saved row for a starting item, merged over its defaults.
const merge = (rows, section, d) => {
  const r = rows.find((x) => x.section === section && x.key === d.key);
  return { ...d, ...(r ? { url: r.url ?? d.url ?? '', status: r.status || d.status, notes: r.notes || '', data: r.data || {}, saved: true } : { url: d.url || '', notes: '', data: {} }) };
};
const customs = (rows, section, kind) => rows.filter((x) => x.section === section && x.custom && (x.data?.kind || '') === (kind || ''))
  .map((r) => ({ key: r.key, title: r.title, url: r.url || '', status: r.status, notes: r.notes || '', data: r.data || {}, custom: true, saved: true }));
const newKey = () => 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------------- page ----------------
function MarketingTabs({ on }) {
  // role="tab" so these never read as plain links (the office menu must keep exactly one link named "Website").
  return (
    <div className="tabs noprint" role="tablist" aria-label="Marketing sections">
      {MARKETING_TABS.map(([k, label]) => (
        <a key={k} role="tab" href={'#/marketing/' + k} className={'btn sm' + (on === k ? '' : ' alt')} aria-selected={on === k}>{label}</a>
      ))}
    </div>
  );
}

export function Marketing({ sub }) {
  const tab = MARKETING_TABS.some(([k]) => k === sub) ? sub : 'email';
  const m = useMarketing();
  return (
    <Page>
      <h1>Marketing</h1>
      <MarketingTabs on={tab} />
      {m.missing && (
        <div className="card soft"><strong>Saving isn't switched on yet.</strong>
          <p className="small" style={{ marginBottom: 0 }}>You can look around and use every link, but changes can't be saved until the marketing table is added to the database. The setup file is <code>supabase/migrations/20261216_marketing.sql</code>.</p></div>
      )}
      {m.error && <div className="err">{m.error}</div>}
      {m.loading ? <p>Loading…</p> : (<>
        {tab === 'email' && <EmailTab m={m} />}
        {tab === 'seo' && <SeoTab m={m} />}
        {tab === 'website' && <WebsiteTab m={m} />}
        {tab === 'links' && <LinksTab m={m} />}
      </>)}
    </Page>
  );
}

// ---------------- shared pieces ----------------
function Ext({ href, children, className = 'btn sm alt' }) {
  if (!href) return null;
  const inApp = href.startsWith('#');
  return <a className={className} href={href} {...(inApp ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>{children}</a>;
}

function statusBadge(s) {
  if (['Live', 'Done', 'Using'].includes(s)) return 'badge solid';
  if (['Needs fixing', 'Needs work'].includes(s)) return 'badge urgent';
  return 'badge';
}

// One item: title, status, link, notes. Opens to edit. extra(f, set) draws extra fields.
function ItemCard({ m, section, item, statuses, urlLabel = 'Link', openLabel = 'Open', actionHref, actionLabel, extra, extraView }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState(item);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (!edit) setF(item); }, [item, edit]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setData = (k) => (e) => setF({ ...f, data: { ...f.data, [k]: e.target.value } });
  const save = async (e) => {
    e?.preventDefault(); setBusy(true); setErr('');
    try {
      await m.save(section, item.key, { title: f.title || item.title, url: (f.url || '').trim() || null, status: f.status, notes: f.notes || null, data: f.data || {}, custom: !!item.custom });
      setEdit(false);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const quickStatus = async (s) => {
    setErr('');
    try { await m.save(section, item.key, { title: item.title, url: item.url || null, status: s, notes: item.notes || null, data: item.data || {}, custom: !!item.custom }); } catch (x) { setErr(x.message); }
  };
  const url = item.url && /^https?:\/\//.test(item.url) ? item.url : '';
  return (
    <div className="card mkitem">
      <div className="spread">
        <strong>{item.title}</strong>
        <span className={statusBadge(item.status)}>{item.status}</span>
      </div>
      {item.tip && !DEMO && <p className="small muted" style={{ margin: '6px 0 0' }}>{item.tip}</p>}
      {!edit && (<>
        {url && <p className="small mkurl"><a href={url} target="_blank" rel="noopener noreferrer">{url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></p>}
        {extraView && extraView(item)}
        {item.notes && <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{item.notes}</p>}
        <div className="btns">
          {url && <Ext href={url} className="btn sm">{openLabel}</Ext>}
          <Ext href={actionHref}>{actionLabel}</Ext>
          <button type="button" className="btn sm alt" onClick={() => setEdit(true)}>Edit</button>
          <select className="mkquick" aria-label={'Status for ' + item.title} value={item.status} onChange={(e) => quickStatus(e.target.value)}>
            {statuses.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
      </>)}
      {edit && (
        <form onSubmit={save}>
          {item.custom && <><label>Name</label><input value={f.title} onChange={set('title')} required /></>}
          <div className="row">
            <div style={{ flex: '3 1 240px' }}><label>{urlLabel}</label><input type="url" placeholder="https://" value={f.url || ''} onChange={set('url')} /></div>
            <div><label>Status</label><select value={f.status} onChange={set('status')}>{statuses.map((s) => <option key={s}>{s}</option>)}</select></div>
          </div>
          {extra && extra(f, setData)}
          <label>Notes</label><textarea value={f.notes || ''} onChange={set('notes')} placeholder="Login email, who set it up, what to fix…" />
          <div className="btns">
            <button className="btn sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="btn sm alt" onClick={() => setEdit(false)}>Cancel</button>
            {item.custom && <button type="button" className="btn sm danger" onClick={async () => { if (window.confirm(`Remove ${item.title}?`)) { try { await m.remove(section, item.key); } catch (x) { setErr(x.message); } } }}>Remove</button>}
          </div>
        </form>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}

function AddItem({ m, section, kind, label, statuses }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', url: '' });
  const [err, setErr] = useState('');
  if (!open) return <div className="btns"><button type="button" className="btn sm alt" onClick={() => setOpen(true)}>+ {label}</button></div>;
  const add = async (e) => {
    e.preventDefault(); setErr('');
    try {
      await m.save(section, newKey(), { title: f.title.trim(), url: f.url.trim() || null, status: statuses[0], data: kind ? { kind } : {}, custom: true, sort: 1000 });
      setF({ title: '', url: '' }); setOpen(false);
    } catch (x) { setErr(x.message); }
  };
  return (
    <form className="card soft" onSubmit={add}>
      <div className="row">
        <div><label>Name</label><input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
        <div style={{ flex: '2 1 240px' }}><label>Link</label><input type="url" placeholder="https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></div>
      </div>
      <div className="btns"><button className="btn sm">Add</button><button type="button" className="btn sm alt" onClick={() => setOpen(false)}>Cancel</button></div>
      {err && <div className="err">{err}</div>}
    </form>
  );
}

function CopyBtn({ text, label = 'Copy' }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="btn sm alt" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* ignore */ } }}>{done ? 'Copied' : label}</button>;
}

function Tally({ items, good, label }) {
  const n = items.filter((i) => good.includes(i.status)).length;
  return <p className="small muted mktally"><strong>{n} of {items.length}</strong> {label}</p>;
}

// ---------------- Links & listings ----------------
function LinksTab({ m }) {
  const groups = LINKS.map((g) => ({ ...g, items: g.items.map((d) => merge(m.rows, 'links', { ...d, status: 'Not started' })) }));
  const all = groups.flatMap((g) => g.items).concat(customs(m.rows, 'links'));
  const mine = customs(m.rows, 'links');
  return (<>
    <BusinessCard m={m} />
    <Tally items={all} good={['Live']} label="profiles live" />
    {groups.map((g) => (
      <section key={g.group}>
        <h2 className="mkh2">{g.group}</h2>
        <div className="mkgrid">
          {g.items.map((it) => (
            <ItemCard key={it.key} m={m} section="links" item={it} statuses={LINK_STATUS} urlLabel="Your profile link" openLabel="Open profile"
              actionHref={it.signup} actionLabel={it.status === 'Not started' ? 'Sign up / claim' : 'Business login'}
              extra={it.reviews ? (f, setData) => (
                <div className="row">
                  <div><label>Star rating</label><input inputMode="decimal" value={f.data.rating || ''} onChange={setData('rating')} placeholder="5.0" /></div>
                  <div><label>Number of reviews</label><input inputMode="numeric" value={f.data.reviews || ''} onChange={setData('reviews')} placeholder="20" /></div>
                </div>) : null}
              extraView={(i) => (i.data.rating || i.data.reviews) ? <p className="small"><strong>{i.data.rating ? `${i.data.rating} ★` : ''}</strong>{i.data.reviews ? ` · ${i.data.reviews} reviews` : ''}</p> : null} />
          ))}
        </div>
      </section>
    ))}
    <section>
      <h2 className="mkh2">Your other pages</h2>
      {mine.length > 0 && <div className="mkgrid">{mine.map((it) => <ItemCard key={it.key} m={m} section="links" item={it} statuses={LINK_STATUS} urlLabel="Your profile link" openLabel="Open profile" />)}</div>}
      <AddItem m={m} section="links" label="Add another page" statuses={LINK_STATUS} />
    </section>
  </>);
}

// The facts every listing should show the same way.
function BusinessCard({ m }) {
  const s = m.settings || {};
  const saved = merge(m.rows, 'links', { key: 'profile', title: 'Business info', status: 'Live' });
  const d = { hours: 'Mon–Fri 8am–9pm · 24-hour emergency service', address: 'Clover, SC 29710', description: 'Local handyman serving Lake Wylie, Clover and nearby. Repairs, carpentry, decks, drywall, painting, plumbing and water heater installs. 24-hour emergency service.', ...saved.data };
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState(d);
  const [err, setErr] = useState('');
  const text = [s.business_name || 'Running With Tools Handyman', d.address, s.business_phone, s.business_email, SITE + '/', d.hours, '', d.description].filter((x) => x != null).join('\n');
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try { await m.save('links', 'profile', { title: 'Business info', status: 'Live', data: f }); setEdit(false); } catch (x) { setErr(x.message); }
  };
  return (
    <div className="card soft">
      <div className="spread"><strong>Use the same info on every listing</strong><span className="small muted">Google ranks you higher when it all matches</span></div>
      {!edit ? (<>
        <pre className="mkbiz">{text}</pre>
        <div className="btns"><CopyBtn text={text} label="Copy all" /><button type="button" className="btn sm alt" onClick={() => { setF(d); setEdit(true); }}>Edit hours and description</button><a className="btn sm alt" href="#/settings">Name, phone and email are in Settings</a></div>
      </>) : (
        <form onSubmit={save}>
          <label>Town / address shown</label><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
          <label>Hours</label><input value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} />
          <label>Short description</label><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <div className="btns"><button className="btn sm">Save</button><button type="button" className="btn sm alt" onClick={() => setEdit(false)}>Cancel</button></div>
        </form>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}

// ---------------- Email ----------------
function fill(t, s) {
  return t.replace(/\{name\}/g, 'there')
    .replace(/\{business\}/g, s.business_name || 'Running With Tools Handyman')
    .replace(/\{phone\}/g, s.business_phone || '')
    .replace(/\{review_link\}/g, s.google_review_url || '[your Google review link: add it in Settings]')
    .replace(/\{quote_link\}/g, link('/quote'));
}

function Template({ m, t }) {
  const saved = merge(m.rows, 'email', { key: t.key, title: t.title, status: 'Ready' });
  const cur = { subject: saved.data.subject ?? t.subject, body: saved.data.body ?? t.body };
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState(cur);
  const [err, setErr] = useState('');
  const s = m.settings || {};
  const subject = fill(cur.subject, s);
  const body = fill(cur.body, s);
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try { await m.save('email', t.key, { title: t.title, status: 'Ready', data: { subject: f.subject, body: f.body } }); setEdit(false); } catch (x) { setErr(x.message); }
  };
  return (
    <div className="card mkitem">
      <strong>{t.title}</strong>
      {!edit ? (<>
        <p className="small" style={{ margin: '6px 0' }}><span className="muted">Subject:</span> {subject}</p>
        <pre className="mkbody">{body}</pre>
        <div className="btns">
          <CopyBtn text={body} label="Copy text" />
          <a className="btn sm alt" href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>Open in email</a>
          <button type="button" className="btn sm alt" onClick={() => { setF(cur); setEdit(true); }}>Edit</button>
        </div>
      </>) : (
        <form onSubmit={save}>
          <label>Subject</label><input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
          <label>Message</label><textarea rows={9} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
          <p className="small muted">Fill-ins: {'{name} {business} {phone} {review_link} {quote_link}'}</p>
          <div className="btns">
            <button className="btn sm">Save</button><button type="button" className="btn sm alt" onClick={() => setEdit(false)}>Cancel</button>
            {saved.saved && <button type="button" className="btn sm alt" onClick={() => setF({ subject: t.subject, body: t.body })}>Back to the original</button>}
          </div>
        </form>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}

function EmailTab({ m }) {
  const s = m.settings || {};
  const tools = EMAIL_TOOLS.map((d) => merge(m.rows, 'email', d)).concat(customs(m.rows, 'email', 'tool'));
  return (<>
    <div className="card soft">
      <strong>Where new work requests are emailed</strong>
      <p className="small" style={{ margin: '6px 0 0' }}>Quote form, tenant and portal requests go to <strong>{s.business_email || 'the business email in Settings'}</strong>. Change it in <a href="#/settings">Settings</a>.</p>
    </div>
    <h2 className="mkh2">Email accounts and tools</h2>
    <div className="mkgrid">
      {tools.map((it) => <ItemCard key={it.key} m={m} section="email" item={it} statuses={TOOL_STATUS} />)}
    </div>
    <AddItem m={m} section="email" kind="tool" label="Add an email tool" statuses={TOOL_STATUS} />
    <h2 className="mkh2">Ready-to-send emails</h2>
    <p className="small muted">Copy one into an email, or press Open in email. Edit them to sound like you.</p>
    <div className="mkgrid">{TEMPLATES.map((t) => <Template key={t.key} m={m} t={t} />)}</div>
  </>);
}

// ---------------- SEO ----------------
function SeoTab({ m }) {
  const todos = SEO_TODOS.map((d) => merge(m.rows, 'seo', { ...d, status: 'To do' })).concat(customs(m.rows, 'seo', 'todo'));
  return (<>
    <div className="card soft">
      <strong>Quick tools</strong>
      <div className="btns">{SEO_TOOLS.map(([label, href]) => <Ext key={label} href={href}>{label}</Ext>)}</div>
    </div>
    <h2 className="mkh2">To-do list</h2>
    <Tally items={todos} good={['Done']} label="done" />
    <div className="mkgrid">
      {todos.map((it) => <ItemCard key={it.key} m={m} section="seo" item={it} statuses={TODO_STATUS} actionHref={it.href} actionLabel="Go there" />)}
    </div>
    <AddItem m={m} section="seo" kind="todo" label="Add a to-do" statuses={TODO_STATUS} />
    <Keywords m={m} />
  </>);
}

function Keywords({ m }) {
  const saved = merge(m.rows, 'seo', { key: 'keywords', title: 'Keywords', status: 'Live' });
  const words = saved.notes || DEFAULT_KEYWORDS;
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(words);
  const [err, setErr] = useState('');
  const list = useMemo(() => words.split('\n').map((x) => x.trim()).filter(Boolean), [words]);
  return (
    <section>
      <h2 className="mkh2">Searches you want to show up for</h2>
      <div className="card">
        {!edit ? (<>
          <div className="chips">{list.map((k) => <a key={k} className="chip" href={'https://www.google.com/search?q=' + encodeURIComponent(k)} target="_blank" rel="noopener noreferrer">{k}</a>)}</div>
          <p className="small muted">Tap one to see who shows up on Google today. Use these words in page titles, Google posts and photo captions.</p>
          <div className="btns"><button type="button" className="btn sm alt" onClick={() => { setV(words); setEdit(true); }}>Edit list</button></div>
        </>) : (
          <form onSubmit={async (e) => { e.preventDefault(); setErr(''); try { await m.save('seo', 'keywords', { title: 'Keywords', status: 'Live', notes: v }); setEdit(false); } catch (x) { setErr(x.message); } }}>
            <label>One search per line</label><textarea rows={8} value={v} onChange={(e) => setV(e.target.value)} />
            <div className="btns"><button className="btn sm">Save</button><button type="button" className="btn sm alt" onClick={() => setEdit(false)}>Cancel</button></div>
          </form>
        )}
        {err && <div className="err">{err}</div>}
      </div>
    </section>
  );
}

// ---------------- Website ----------------
function WebsiteTab({ m }) {
  const pages = SITE_PAGES.map((d) => merge(m.rows, 'website', d)).concat(customs(m.rows, 'website', 'page'));
  const quote = link('/quote');
  const portal = link('/portal');
  return (<>
    <div className="card soft">
      <strong>runningwithtoolshandyman.com</strong>
      <div className="btns">{WEBSITE_LINKS.map(([label, href]) => <Ext key={label} href={href}>{label}</Ext>)}</div>
    </div>
    <div className="card">
      <strong>App links the website uses</strong>
      <p className="small muted" style={{ margin: '6px 0' }}>Every "get a quote" button on the site should go to the quote form.</p>
      <label>Quote form (homeowners)</label>
      <div className="linkbox"><input readOnly value={quote} onFocus={(e) => e.target.select()} aria-label="Quote form link" /><CopyBtn text={quote} /></div>
      <label>Homeowner and realtor portal</label>
      <div className="linkbox"><input readOnly value={portal} onFocus={(e) => e.target.select()} aria-label="Portal link" /><CopyBtn text={portal} /></div>
    </div>
    <h2 className="mkh2">Pages</h2>
    <Tally items={pages} good={['Live']} label="pages live" />
    <div className="mkgrid">
      {pages.map((it) => <ItemCard key={it.key} m={m} section="website" item={it} statuses={PAGE_STATUS} urlLabel="Page address" openLabel="View page" />)}
    </div>
    <AddItem m={m} section="website" kind="page" label="Add a page" statuses={PAGE_STATUS} />
  </>);
}
