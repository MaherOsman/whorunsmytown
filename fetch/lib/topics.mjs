// A first guess at an agenda item's topic from words in its title. Reviewers fix it in the pull
// request when it's wrong; the guess just saves them typing.

const RULES = [
  ["housing", /\bhous|tenant|rent\b|rental|evict|homeless|affordable|dwelling|shelter|encampment/i],
  ["public-safety", /sheriff|police|fire\b|fire department|jail|custody|probation|public safety|emergency|district attorney|surveillance|license plate|military equipment|crime/i],
  ["transportation", /transit|traffic|street|road|bike|bicycle|pedestrian|parking|vta|caltrain|bart|expressway|highway/i],
  ["budget", /budget|appropriation|fiscal|tax\b|bond|revenue|salary|compensation|fee schedule|audit|financ/i],
  ["public-health", /health|hospital|clinic|medical|mental|behavioral|substance|public health|vaccin/i],
  ["environment", /climate|environment|sustainab|water quality|stormwater|waste|recycl|energy|solar|emission|coastal|erosion/i],
  ["parks-and-recreation", /park|recreation|trail|open space|library|pool/i],
  ["schools", /school|education|student|youth|child care|childcare/i],
  ["infrastructure", /construct|contract for|repair|capital improvement|facility|sewer|pipeline|infrastructure|public works/i],
  ["economic-development", /business|economic|workforce|jobs|small business|tourism|downtown/i],
  ["governance", /ordinance code|election|redistrict|appoint|commission|committee|charter|policy|legislative|ethics|minutes/i],
];

export function guessTopics(title) {
  const hits = RULES.filter(([, re]) => re.test(title)).map(([t]) => t);
  return hits.length ? hits.slice(0, 2) : ["other"];
}
