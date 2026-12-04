export interface MailMergeRecipient {
  email: string;
  name: string;
  firstName: string;
  username: string;
  domain: string;
  domainName: string;
  company: string;
  customFields: Record<string, string>;
}

export interface MailMergeParseResult {
  recipients: MailMergeRecipient[];
  invalidEntries: string[];
  duplicateCount: number;
  customHeaders: string[];
}

const EMAIL_RE = /^[^\s@,;<>"]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

const SECOND_LEVEL_TLDS = new Set([
  'co.uk',
  'org.uk',
  'gov.uk',
  'ac.uk',
  'com.au',
  'net.au',
  'org.au',
  'co.nz',
  'co.za',
  'com.br',
  'co.jp',
  'co.in',
  'com.sg',
  'com.mx',
]);

/**
 * Extracts the local username portion before "@" (e.g. "you" from "you@mail.com", "any" from "any@shell.com").
 */
export function extractEmailUsername(email: string): string {
  const cleaned = email.trim();
  const atIdx = cleaned.indexOf('@');
  if (atIdx <= 0) return '';
  return cleaned.slice(0, atIdx);
}

/**
 * Extracts the full domain after "@" (e.g. "mail.com" from "any@mail.com").
 */
export function extractEmailDomain(email: string): string {
  const cleaned = email.trim().toLowerCase();
  const atIdx = cleaned.indexOf('@');
  if (atIdx === -1 || atIdx === cleaned.length - 1) return '';
  return cleaned.slice(atIdx + 1);
}

/**
 * Extracts the core domain label without TLD (e.g. "mail" from "any@mail.com", "shell" from "any@shell.com",
 * "acme" from "alice@sub.acme.co.uk").
 */
export function extractEmailDomainName(email: string): string {
  const domain = extractEmailDomain(email);
  if (!domain) return '';
  const parts = domain.split('.').filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  if (parts.length >= 3) {
    const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
    if (SECOND_LEVEL_TLDS.has(lastTwo)) {
      return parts[parts.length - 3];
    }
  }
  return parts[parts.length - 2];
}

function deriveFirstName(name: string, email: string): string {
  const cleaned = name.trim();
  if (cleaned) {
    return cleaned.split(/\s+/)[0] || cleaned;
  }
  const local = extractEmailUsername(email);
  const token = local.split(/[._+-]+/)[0] || '';
  return token ? token.charAt(0).toUpperCase() + token.slice(1) : 'there';
}

/**
 * Builds a MailMergeRecipient from a single email address for single-message template substitution.
 */
export function createRecipientFromEmail(email: string, name = '', company = ''): MailMergeRecipient {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim();
  return {
    email: cleanEmail,
    name: cleanName,
    firstName: deriveFirstName(cleanName, cleanEmail),
    username: extractEmailUsername(cleanEmail),
    domain: extractEmailDomain(cleanEmail),
    domainName: extractEmailDomainName(cleanEmail),
    company: company.trim(),
    customFields: {},
  };
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses raw recipient input supporting:
 * - CSV with headers (e.g. "email,name,company,role")
 * - Headerless CSV rows ("Alice Chen, alice@acme.io, Acme Corp")
 * - Display name format ("Alice Chen <alice@acme.io>")
 * - Plain newline, comma, or semicolon-separated email lists
 */
export function parseMailMergeRecipients(rawInput: string, maxRecipients = 500): MailMergeParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { recipients: [], invalidEntries: [], duplicateCount: 0, customHeaders: [] };
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const seenEmails = new Set<string>();
  const recipients: MailMergeRecipient[] = [];
  const invalidEntries: string[] = [];
  let duplicateCount = 0;
  let customHeaders: string[] = [];

  const addRecipient = (candidate: {
    email: string;
    name?: string;
    company?: string;
    customFields?: Record<string, string>;
  }, rawLabel: string) => {
    const email = candidate.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 254) {
      invalidEntries.push(rawLabel.slice(0, 120));
      return;
    }
    if (seenEmails.has(email)) {
      duplicateCount += 1;
      return;
    }
    if (recipients.length >= maxRecipients) return;
    seenEmails.add(email);
    const name = (candidate.name || '').trim();
    const company = (candidate.company || '').trim();
    recipients.push({
      email,
      name,
      firstName: deriveFirstName(name, email),
      username: extractEmailUsername(email),
      domain: extractEmailDomain(email),
      domainName: extractEmailDomainName(email),
      company,
      customFields: candidate.customFields ?? {},
    });
  };

  // Detect CSV header line (must contain an "email" column and no "@" sign on header row)
  const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase().replace(/[^a-z0-9_]/g, '_'));
  const emailColIdx = firstCols.findIndex((c) => c === 'email' || c === 'email_address' || c === 'e_mail');
  const hasCsvHeader = emailColIdx !== -1 && !lines[0].includes('@');

  if (hasCsvHeader) {
    const nameColIdx = firstCols.findIndex((c) => c === 'name' || c === 'full_name' || c === 'fullname');
    const firstNameColIdx = firstCols.findIndex((c) => c === 'first_name' || c === 'firstname' || c === 'first');
    const companyColIdx = firstCols.findIndex((c) => c === 'company' || c === 'organization' || c === 'org');
    customHeaders = firstCols.filter(
      (c, idx) =>
        Boolean(c) &&
        idx !== emailColIdx &&
        idx !== nameColIdx &&
        idx !== firstNameColIdx &&
        idx !== companyColIdx
    );

    for (let i = 1; i < lines.length; i += 1) {
      const cols = splitCsvLine(lines[i]);
      const email = cols[emailColIdx] || '';
      const rawName = nameColIdx !== -1 ? cols[nameColIdx] || '' : '';
      const explicitFirst = firstNameColIdx !== -1 ? cols[firstNameColIdx] || '' : '';
      const name = rawName || explicitFirst;
      const company = companyColIdx !== -1 ? cols[companyColIdx] || '' : '';
      const customFields: Record<string, string> = {};
      firstCols.forEach((header, idx) => {
        if (header && cols[idx] !== undefined) {
          customFields[header] = cols[idx];
        }
      });
      if (explicitFirst) {
        customFields.first_name = explicitFirst;
      }
      addRecipient({ email, name, company, customFields }, lines[i]);
    }

    return { recipients, invalidEntries, duplicateCount, customHeaders };
  }

  for (const line of lines) {
    // Check if the line is multiple plain emails/name<email> separated by semicolons or commas
    const parts = line.includes(';')
      ? line.split(';').map((p) => p.trim()).filter(Boolean)
      : splitCsvLine(line);

    const emailIndices = parts
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => {
        const angle = p.match(/<([^>]+)>/);
        const extracted = angle ? angle[1].trim() : p.trim();
        return EMAIL_RE.test(extracted);
      });

    if (emailIndices.length > 1) {
      // Multiple addresses on one line: "a@x.com, Bob <b@y.com>"
      for (const part of parts) {
        const angle = part.match(/^([^<]*)<([^>]+)>$/);
        if (angle) {
          addRecipient({ name: angle[1].replace(/^["']|["']$/g, '').trim(), email: angle[2] }, part);
        } else {
          addRecipient({ email: part }, part);
        }
      }
    } else if (emailIndices.length === 1) {
      const { p: rawEmailPart, idx: eIdx } = emailIndices[0];
      const angle = rawEmailPart.match(/^([^<]*)<([^>]+)>$/);
      const email = angle ? angle[2].trim() : rawEmailPart.trim();
      let name = angle ? angle[1].replace(/^["']|["']$/g, '').trim() : '';
      let company = '';
      const otherParts = parts.filter((_, idx) => idx !== eIdx).filter(Boolean);
      if (!name && otherParts[0]) {
        name = otherParts[0];
        company = otherParts[1] || '';
      } else if (otherParts[0]) {
        company = otherParts[0];
      }
      addRecipient({ email, name, company }, line);
    } else {
      invalidEntries.push(line.slice(0, 120));
    }
  }

  return { recipients, invalidEntries, duplicateCount, customHeaders };
}

/**
 * Safely substitutes merge tags like {{email}}, {{you}}, {{domain_name}}, {{mail}}, {{domain}},
 * {{first_name}}, {{name}}, {{company}}, and any custom CSV column headers for a given recipient.
 */
export function renderMergeTemplate(template: string, recipient: MailMergeRecipient): string {
  const username = recipient.username || extractEmailUsername(recipient.email);
  const domain = recipient.domain || extractEmailDomain(recipient.email);
  const domainName = recipient.domainName || extractEmailDomainName(recipient.email);

  const lookup: Record<string, string> = {
    email: recipient.email,
    you: username,
    user: username,
    username,
    domain,
    domain_name: domainName,
    mail: domainName,
    brand: domainName,
    name: recipient.name || recipient.firstName,
    first_name: recipient.customFields.first_name || recipient.firstName,
    firstname: recipient.customFields.first_name || recipient.firstName,
    company: recipient.company,
    ...recipient.customFields,
  };

  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    return lookup[key] ?? '';
  });
}

/**
 * Splits a BCC recipient list into safe SMTP/Nylas-compliant batches (default max 50 BCCs per send).
 */
export function chunkBccBatches<T>(items: T[], batchSize = 50): T[][] {
  const safeSize = Math.max(1, Math.min(100, Math.floor(batchSize)));
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    batches.push(items.slice(i, i + safeSize));
  }
  return batches;
}

/**
 * Validates and parses a simple comma/semicolon-separated list of CC or BCC emails.
 */
export function parseAddressList(raw: string, maxCount = 100): string[] {
  if (!raw.trim()) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  const tokens = raw.split(/[;,\n]+/).map((t) => t.trim()).filter(Boolean);
  for (const token of tokens) {
    const angle = token.match(/<([^>]+)>/);
    const email = (angle ? angle[1] : token).trim().toLowerCase();
    if (EMAIL_RE.test(email) && email.length <= 254 && !seen.has(email)) {
      seen.add(email);
      out.push(email);
      if (out.length >= maxCount) break;
    }
  }
  return out;
}
