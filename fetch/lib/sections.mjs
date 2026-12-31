// Decides which agenda sections are worth listing. The site lists what a body will debate, not
// the consent calendar (dozens of routine items passed in one vote), ceremonies or closed session.
//
// The consent calendar is "sticky": many agendas split it into department sub-headings
// ("Finance Agency", "Airport", ...), so once it starts, everything stays skipped until a heading
// that clearly starts debated business again.

export const SKIP = /consent|opening|call to order|roll call|pledge|invocation|ceremon|commendation|proclamation|presentation|public issues|public comment|closed session|closing|adjourn|announcement|minutes approval|approval of the agenda|page break/i;
export const RESUME = /regular (agenda|calendar)|items for discussion|discussion items|departmental|time certain|public hearing|new business|old business|unfinished business|general business|action items/i;

// Rows that sit outside a skipped section but are housekeeping, not business: interpretation
// notices, the council's own calendar, minutes of other boards, members' comments.
export const PROCEDURAL = /^(subject:\s*)?(language access instructions|tentative (council )?meeting agenda calendar|(board\/commission )?meeting minutes\b|(city )?council comments\b|request to add (an )?item to (a )?future agenda|presentation of the pet of the week)/i;

export const isProcedural = (title = "") => PROCEDURAL.test(title.replace(/\s+/g, " ").trim());

export function sectionFilter({ skip = SKIP, resume = RESUME } = {}) {
  let skipping = false, inConsent = false;
  return {
    /** Call for each heading, in agenda order. */
    heading(title) {
      // Consent wins over resume words later in the heading ("Consent Calendar - items removed
      // from it will be considered at the end of the regular agenda"), unless the heading starts
      // with them ("Discussion items, including those pulled from consent").
      const lead = title.replace(/^[\s\dIVXivx.:)-]+/, "");
      if (/consent/i.test(title) && !resume.test(lead.slice(0, 40))) inConsent = skipping = true;
      else if (resume.test(title)) inConsent = skipping = false;
      else if (skip.test(title)) skipping = true;
      else skipping = inConsent; // a department sub-heading: skipped only inside the consent calendar
    },
    get skipping() {
      return skipping;
    },
  };
}
