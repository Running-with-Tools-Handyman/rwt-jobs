// The rest of the office: marketing lists, bug reports and sign-ins.
import { at } from './when.js';

export function fillOffice(x) {
  const { add, day } = x;
  const item = (section, key, title, status, more = {}) => add('marketing_items', { section, key, title, status, ...more });
  for (const [key, title, status, rating, reviews] of [['google', 'Google Business Profile', 'Live', '4.9', '63'], ['facebook', 'Facebook page', 'Live', '5.0', '21'], ['nextdoor', 'Nextdoor', 'Live', '4.9', '34'], ['instagram', 'Instagram', 'Live'], ['yelp', 'Yelp', 'Live', '4.8', '12'], ['bbb', 'BBB (Better Business Bureau)', 'Signed up'],
    ['angi', "Angi (Angie's List)", 'Live', '4.9', '17'], ['thumbtack', 'Thumbtack', 'Signed up'], ['houzz', 'Houzz', 'Live', '5.0', '8'], ['bing', 'Bing Places', 'Live'], ['apple', 'Apple Business Connect', 'Live'], ['foursquare', 'Foursquare', 'Signed up'], ['bark', 'Bark', 'Not using'], ['yp', 'Yellow Pages (YP.com)', 'Needs fixing'], ['youtube', 'YouTube', 'Live'], ['lw_chamber', 'Lake Wylie Chamber of Commerce', 'Live']])
    item('links', key, title, status, { data: rating ? { rating, reviews } : {} });
  for (const [key, title, status, notes] of [['indexed', 'Get the site into Google and Bing', 'Done'], ['hours', 'One set of hours everywhere', 'Done'], ['gbp_emergency', 'Say "24-hour emergency service" on Google', 'Done'], ['reviews', 'Ask every finished job for a review', 'Working on it', '63 so far. Goal is 100 by summer.'], ['review_quotes', 'Put review quotes and job photos on the site', 'Working on it'], ['pages', 'Publish the deck and emergency pages', 'Done'], ['h1', 'Give every page one main heading (H1)', 'Done']])
    item('seo', key, title, status, { notes: notes || null });

  item('email', 'sellbird', 'Realtor outreach', 'Using', { url: '', notes: '40 local realtors on the list.' });
  item('email', 'newsletter', 'Customer newsletter', 'Using', { url: '', notes: 'Fall issue went to 212 past customers.' });

  const bug = (description, page, status, ago, more = {}) => add('bug_reports', { description, page_url: `${location.origin}${location.pathname}#${page}`, page_title: 'Running With Tools', reporter_email: 'dana.whitaker@example.com', browser: 'Chrome', viewport: '1440x900 @2x', status, created_at: at(day(-ago), '13:20'), seen_at: at(day(-ago), '13:19'), ...more });
  bug('The photo on a daily report was sideways on my phone.', '/project/demo', 'fixed', 12, { claude_plan: 'Read the turn setting saved inside the photo and straighten it before it is saved.' });
  bug('Can the schedule remember that I was looking at the week view?', '/commercial/schedule', 'planned', 3, { claude_plan: 'Remember the last view in this browser and open the schedule to it. No database change is needed.' });
  bug('The Print button on a pay stub is hard to find.', '/hr/payroll', 'new', 1);
}
