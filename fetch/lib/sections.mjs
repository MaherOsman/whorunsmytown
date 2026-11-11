// Decides which agenda sections are worth listing. The site lists what a body will debate, not
// the consent calendar (dozens of routine items passed in one vote), ceremonies or closed session.
//
// The consent calendar is "sticky": many agendas split it into department sub-headings
// ("Finance Agency", "Airport", ...), so once it starts, everything stays skipped until a heading
// that clearly starts debated business again.

export const SKIP = /consent|opening|call to order|roll call|pledge|invocation|ceremon|commendation|proclamation|presentation|public issues|public comment|closed session|closing|adjourn|announcement|minutes approval|approval of the agenda|page break/i;
export const RESUME = /regular (agenda|calendar)|items for discussion|discussion items|departmental|time certain|public hearing|new business|old business|unfinished business|general business|action items/i;

export function sectionFilter({ skip = SKIP, resume = RESUME } = {}) {
  let skipping = false, inConsent = false;
  return {
    /** Call for each heading, in agenda order. */
    heading(title) {
      if (resume.test(title)) inConsent = skipping = false;
      else if (/consent/i.test(title)) inConsent = skipping = true;
      else if (skip.test(title)) skipping = true;
      else skipping = inConsent; // a department sub-heading: skipped only inside the consent calendar
    },
    get skipping() {
      return skipping;
    },
  };
}
