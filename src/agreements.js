// Agreements copied onto each new estimate, tailored to the property and the client.
//
// Residential jobs start from Settings > Standard agreement. Commercial jobs start from
// Settings > Commercial agreement (or COMMERCIAL_AGREEMENT below if that is empty).
// Then extra terms for the kind of building and the kind of client are added at the end.
// The office can still edit the agreement on each estimate before sending it.
//
// STARTER TEXT: have a local attorney review all of this before relying on it.

export const CLIENT_ROLES = {
  homeowner: [
    ['homeowner', 'Homeowner (lives there)'],
    ['landlord', 'Landlord / property manager'],
    ['realtor_client', 'Buying or selling (realtor job)'],
  ],
  commercial: [
    ['building_owner', 'Building owner'],
    ['business_tenant', 'Business tenant (leases the space)'],
    ['property_manager', 'Property manager'],
  ],
};
export const CLIENT_ROLE_LABEL = Object.fromEntries([...CLIENT_ROLES.homeowner, ...CLIENT_ROLES.commercial]);

// Who the client is on a job. Office requests say so; older and portal jobs are worked out.
export function clientRole(req) {
  if (req?.client_role) return req.client_role;
  if (req?.property_kind === 'commercial') return 'building_owner';
  if (req?.realtor_user_id || req?.properties?.client_side) return 'realtor_client';
  if (req?.source === 'tenant report' || req?.properties?.tenant_name || req?.properties?.own_rent === 'landlord') return 'landlord';
  return 'homeowner';
}

export const COMMERCIAL_AGREEMENT = `COMMERCIAL SERVICE AGREEMENT

This agreement is between Running With Tools Handyman ("we," "us") and the business or organization named on this estimate ("Client"). The person signing confirms they are authorized to sign for the Client. By signing, the Client accepts the estimate above and these terms.

1. SCOPE OF WORK
We will perform only the work described in the estimate. Anything not listed is not included. Work may be performed by our employees or by independent subcontractors we select and supervise. This is repair and maintenance work; we do not provide engineering, design or work that requires a licensed electrical, plumbing or mechanical contractor unless the estimate says so.

2. PRICE AND ESTIMATE VALIDITY
The price is shown on the estimate. Unless stated otherwise, it includes labor and the materials listed and assumes work during normal business hours (Monday to Friday, 8am to 5pm). Work the Client asks to be done after hours, on weekends or on holidays may be billed at a higher rate, which we will quote first. This estimate is valid until the date shown on it.

3. DEPOSIT, PAYMENT AND PURCHASE ORDERS
If a deposit is shown on the estimate, it is due when the Client signs. The balance is due within 15 days of the invoice date. If the Client needs a purchase order number, W-9, or vendor setup, please send it before work starts; a missing PO number does not delay payment. Unpaid balances may be charged a late fee of 1.5% per month. The Client agrees to pay reasonable collection costs on past-due balances, as the law allows.

4. CHANGES TO THE WORK
Any change to the scope, materials or price must be approved in writing (including by email or text) by the Client's authorized contact before the extra work is done.

5. HIDDEN OR UNEXPECTED CONDITIONS
Some problems can't be seen until work begins, such as rot, water damage, mold, pests, faulty wiring or plumbing, asbestos, or work that does not meet code. If we find one, we will stop, explain it, and give the Client a price to deal with it. We are not responsible for pre-existing conditions or for testing or removing hazardous materials.

6. ACCESS, SCHEDULING AND BUSINESS OPERATIONS
The Client will provide safe access to the work area at the scheduled time, including keys, alarm codes, elevator and loading-dock access, and parking, plus working power and water where needed. The Client is responsible for notifying its employees, tenants, customers and building management of the work. We will work to keep disruption low, but we are not responsible for lost business, lost income or downtime while work is being done. A missed appointment without at least 24 hours' notice may be charged a trip fee.

7. SITE RULES, SAFETY AND INSURANCE
We will follow the Client's reasonable written site rules and safety requirements. We carry general liability insurance and will provide a certificate of insurance on request; requests to add the Client or landlord as additional insured must be made before work starts and may affect price.

8. PERMITS AND LANDLORD APPROVAL
If the work needs a permit, we will tell the Client before starting, and permit fees will be added unless already included. If the Client leases the space, the Client is responsible for getting any landlord or building approval the lease requires.

9. MATERIALS
Materials we supply remain our property until paid for. If the Client supplies materials or fixtures, we are not responsible for their quality, fit, defects or warranty.

10. WORKMANSHIP WARRANTY
We warrant our workmanship for one (1) year from completion. If something we did fails because of how we did it, we will fix it at no charge. This does not cover normal wear, misuse, heavy commercial use beyond what the item is made for, damage by others, customer-supplied materials, or manufacturers' defects.

11. CANCELLATION
If the Client cancels before work begins, we may keep the cost of any special-order or non-returnable materials already purchased. If the Client cancels after work begins, the Client agrees to pay for work completed and materials purchased to that point.

12. DELAYS
We are not responsible for delays caused by weather, material shortages, building access, other trades, or things outside our control. We will keep the Client informed.

13. LIABILITY
Our total liability under this agreement is limited to the amount paid for the work, except where the law does not allow this limit. Neither side is liable to the other for lost profits or indirect damages.

14. PHOTOS
We may take photos of the work for our records. We will not post photos showing the Client's name, signage or address online without permission.

15. DISPUTES
If there is a problem, please contact us first. We will work in good faith to make it right. This agreement is governed by the laws of the state where the work is done.

16. ENTIRE AGREEMENT AND ELECTRONIC SIGNATURE
This estimate and these terms are the entire agreement between us. Signing electronically is the same as signing on paper.
`;

// Extra terms for each kind of commercial building (keys match COMMERCIAL_TYPES in owner.jsx).
const BUILDING_TERMS = {
  Office: [
    'Where we can, noisy or dusty work will be scheduled before or after office hours.',
    'The Client is responsible for moving or protecting computers, servers, files and other sensitive equipment in the work area. We will not touch network or IT equipment.',
  ],
  Retail: [
    'Work in customer areas will be scheduled before opening, after closing, or with the area closed off. The Client is responsible for moving merchandise and displays out of the work area.',
    'We will keep the work area separated from shoppers, but the Client is responsible for store security and inventory while we are on site.',
  ],
  'Mixed-use': [
    'If the building has residential units, the Client is responsible for giving residents any notice the lease or law requires before we enter a unit.',
    'Buildings built before 1978 may contain lead-based paint. If our work disturbs painted surfaces in residential or child-occupied areas, we will follow lead-safe work practices, which may affect price and schedule.',
  ],
  'Restaurant / food service': [
    'The Client is responsible for closing, clearing and protecting food-prep and food-storage areas before we start, and for cleaning and sanitizing food-contact surfaces before reopening them.',
    'We do not service gas lines, hood suppression systems or refrigeration systems unless the estimate says so; those need licensed specialists.',
    'Grease, drain and kitchen-equipment problems may need more than one visit. Kitchen downtime is not our responsibility.',
  ],
  'Industrial / warehouse': [
    'The Client is responsible for locking out and tagging out machinery and power in the work area, and for keeping forklift and vehicle traffic away from our crew.',
    'We will follow the Client\'s site safety rules and OSHA requirements. Lifts and heavy equipment needed for the job are included only if listed on the estimate.',
  ],
  'Multi-family / apartments': [
    'The Client is responsible for giving tenants any entry notice the lease or law requires and for arranging access to occupied units.',
    'Buildings built before 1978 may contain lead-based paint. If our work disturbs painted surfaces, we will follow lead-safe work practices, which may affect price and schedule.',
    'Requests made to us directly by tenants are not approved work unless the Client approves them in writing.',
  ],
  'Medical / dental': [
    'We will not access, view or handle patient records or protected health information. The Client is responsible for securing records and screens in the work area.',
    'The Client will tell us about any infection-control, sterile-area or radiation-safety rules. Work in patient areas will be scheduled when patients are not present unless agreed otherwise.',
    'We do not service medical gas, medical equipment or X-ray equipment.',
  ],
  'Hotel / hospitality': [
    'The Client is responsible for taking guest rooms or areas out of service while we work and for notifying guests.',
    'Lost room nights or guest compensation are not our responsibility.',
  ],
  'Church / nonprofit': [
    'Work will be scheduled around services and events the Client tells us about in advance.',
    'If the Client is tax-exempt, please send the exemption certificate before invoicing so tax can be removed where allowed.',
  ],
  'School / daycare': [
    'Work will be scheduled when children are not present, or in areas closed off from children. The Client will tell us its rules for contractors on site, including any background-check requirements.',
    'Buildings built before 1978 may contain lead-based paint. If our work disturbs painted surfaces in child-occupied areas, we will follow lead-safe work practices, which may affect price and schedule.',
  ],
};

// Extra terms for each kind of client.
const CLIENT_TERMS = {
  landlord: { title: 'RENTAL PROPERTY', terms: [
    'You confirm you own or manage this property and are authorized to approve this work. You are responsible for payment, not the tenant.',
    'You are responsible for giving the tenant any entry notice the lease or law requires and for arranging access. If the tenant does not let us in at the scheduled time, a trip fee may be charged.',
    'Tenant requests for extra work are not approved unless you approve them in writing.',
  ] },
  realtor_client: { title: 'HOME SALE REPAIRS', terms: [
    'This work may be requested to meet a home inspection, repair addendum or closing deadline. We will do our best to finish before the deadline, but we cannot guarantee it, and we are not responsible for delayed or failed closings.',
    'We repair the items listed on the estimate. We do not certify that the home will pass a re-inspection or meet a buyer\'s or lender\'s requirements. We will provide receipts and photos for your closing file.',
    'The real estate agent who referred this job is not a party to this agreement and is not responsible for payment unless they sign it.',
  ] },
  business_tenant: { title: 'LEASED SPACE', terms: [
    'The Client leases this space. The Client confirms it has any landlord or building-management approval the lease requires for this work, and the Client (not the landlord) is responsible for payment unless the landlord signs.',
  ] },
  property_manager: { title: 'MANAGED PROPERTY', terms: [
    'The signer manages this property for its owner and confirms they are authorized to approve this work for the owner. The management company and the owner are both responsible for payment.',
    'Invoices go to the management company unless the Client tells us otherwise in writing.',
  ] },
};

const block = (title, terms) => terms?.length ? `\nADDITIONAL TERMS: ${title}\n${terms.map((t, i) => `${String.fromCharCode(97 + i)}) ${t}`).join('\n')}\n` : '';

// Extra-terms sections for one job, as text (empty for a plain homeowner job).
export function agreementExtras(req) {
  const role = clientRole(req);
  let out = '';
  if (req?.property_kind === 'commercial') out += block(`${String(req.commercial_type || 'COMMERCIAL').toUpperCase()} PROPERTY`, BUILDING_TERMS[req.commercial_type]);
  const c = CLIENT_TERMS[role];
  if (c) out += block(c.title, c.terms);
  return out;
}

// The full agreement for a new estimate on this job.
export function agreementFor(req, settings) {
  const base = req?.property_kind === 'commercial'
    ? (settings?.commercial_agreement_text || COMMERCIAL_AGREEMENT)
    : (settings?.agreement_text || '');
  return (base.trimEnd() + '\n' + agreementExtras(req)).trimEnd() + '\n';
}
