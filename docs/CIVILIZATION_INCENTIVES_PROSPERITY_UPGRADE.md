# MICROVERSE MK2 — Civilization Incentives & Prosperity Upgrade

## Design principle
The player creates opportunity; Homies create civilization. Systems must produce observable, persistent simulation outcomes rather than decorative bonuses. Preserve deterministic simulation, save compatibility, physical constraints, and adaptive near/regional/distant simulation tiers.

## Existing systems to extend (do not duplicate)
The current codebase already contains:
- Functional housing, room types, household bed capacity, doors, beds, furniture use, size-compatible access, and housing interaction telemetry.
- Rest goals that route inhabitants home, open doors, use assigned beds, close doors, and apply bed recovery bonuses.
- Road project planning and a road-building goal; the transportation layer includes trails, dirt/stone roads, bridges, vehicles, and logistics.
- Agriculture with crop families, soil fertility, moisture, rotation, seed quality, greenhouses, and food spoilage.
- Fauna with wild ecology, domestication, livestock needs, reproduction, and animal products.
- Nutrition reserves, protein adequacy, biological conditioning/recovery, and size development.
- Personality, personal ambitions, clan tendencies, exploration, teaching, experimentation, and knowledge transfer.

## Upgrade objectives

### 1. Context-aware utility AI
Extend the existing goal-scoring system rather than introducing a second planner.
- Score goals using urgency, household needs, clan reserves, season, distance, travel risk, available labor, skill, personality, prior success, and long-term benefit.
- Use hysteresis and persistent plans to prevent goal thrashing.
- Never let optional exploration, road work, or luxury needs override urgent thirst, hunger, danger, infant care, or critical recovery.
- Add measurable telemetry for selected goal, rejected alternatives, and the reason a goal won.

### 2. Beds, sleep, recovery, and conditioning
- Keep bed use physical: the inhabitant must reach the doorway, pass size clearance, enter, claim a compatible bed, and release it after use.
- Separate sleep quality from time spent resting. Evaluate bed quality, room enclosure, temperature, noise/safety, health, nutrition, hydration, and uninterrupted rest.
- Feed recovery quality into the existing biological development recovery/conditioning state.
- Physical work and exercise may improve conditioning gradually; adequate nutrition and recovery are required to retain gains.
- Cap bonuses, apply diminishing returns, and avoid instant or unlimited strength/endurance growth.

### 3. Doors and building usability
- Preserve doors as real path portals with open/closed state and physical clearance.
- Improve path planning to recognize a usable doorway before declaring a building inaccessible.
- Close doors only when no resident or visitor is passing through; avoid trapping agents or blocking emergency exits.
- Track door failures, blocked access, and successful entries/exits.

### 4. Road networks and logistics
- Make road projects emerge from repeated travel demand between homes, farms, water, forests, mines, workshops, markets, and neighboring settlements.
- Retain the existing 1.5x road-travel incentive, but make it apply only to usable connected road segments.
- Prioritize short links that reduce total travel time or hauling cost; connect paths into networks rather than isolated decorative strips.
- Encourage bridges and safe crossings when route savings justify their real material and maintenance costs.
- Track route usage, travel time saved, cargo moved, and maintenance burden.

### 5. Central resource basin and exploration
- Add a resource-rich central region as a discoverable destination, not an instant global knowledge reveal.
- Distribute useful resources across a balanced gradient: fertile land, freshwater, hardwood, stone, clay, exposed metal ores, wild foods, medicinal plants, and selected rare deposits.
- Ensure founding regions remain viable; the center must reward exploration without making early survival dependent on reaching it.
- Homies should learn about the basin through personal observation, maps, travelers, trade, and shared knowledge.
- Exploration decisions must consider curiosity, ambition, provisions, season, distance, danger, and expected value.
- Establish camps, outposts, trade routes, shared markets, negotiation, and competition organically.

### 6. Agriculture, animal husbandry, and food security
- Extend current farming with practical crop planning: seasonal suitability, crop rotation, seed reserves, irrigation, harvest timing, preservation, and winter stores.
- Expand livestock behavior through suitable shelter, feed/water access, health, stress, breeding compatibility, lineage, and selective traits over generations.
- Avoid runaway breeding; use carrying capacity, feed availability, disease risk, and humane herd management.
- Treat food reserves as a household/clan planning problem, not only an individual hunger reaction.

### 7. Protein and balanced nutrition
- Keep calories, protein, carbohydrates, fats, micronutrient quality, hydration, and food freshness distinct.
- Protein sources include legumes, eggs, fish, milk, meat, nuts/seeds, and derived foods when supported by the material catalog.
- Tie muscle development, child growth, recovery, health, and work capacity to sustained balanced nutrition plus age, genetics, activity, and rest.
- Do not make protein alone a direct unlimited strength multiplier.

### 8. Inter-clan contact and civilization growth
- Use exploration, roads, trade, shared knowledge, and social relationships to create first contact.
- Allow peaceful trade, diplomacy, alliances, shared towns, migration, rivalry, and conflict to emerge from needs and relationships.
- Individual relationships and knowledge transfer may cross clan boundaries.
- Preserve independent personalities and the possibility of refusal, disagreement, or leaving a clan.

## Performance and safety constraints
- Keep expensive reasoning event-driven and staggered; do not run full-world scans for every inhabitant each frame.
- Nearby agents may use detailed utility scoring; regional and distant populations must use batched causal updates with persistent goals.
- Reuse spatial indexes and caches; avoid repeated allocations and repeated scans of all properties, agents, and animals.
- Never trade simulation correctness or world/visual consistency for a superficial FPS increase.
- Preserve Auto graphics + Balanced simulation as the intended default.
- Avoid high-frequency flashing, strobing, and abrupt lighting transitions.

## Acceptance tests
1. A tired inhabitant with a compatible bed reaches and uses it; an oversized inhabitant adapts or chooses a valid alternative without clipping.
2. A closed door can be opened and traversed; an agent is never trapped by a door closing during passage.
3. Road construction is selected when repeated route demand and available resources justify it; connected roads reduce measured travel cost by the configured incentive.
4. Explorers can discover the central basin gradually; no clan is forced to leave a viable founding region to survive.
5. Farms and livestock remain viable under seasonal resource constraints and do not create unbounded population/resource growth.
6. Sustained balanced nutrition, activity, and recovery improve conditioning gradually with hard caps and diminishing returns.
7. Inter-clan contact creates persistent knowledge/relationship/trade outcomes and is not triggered by omniscient knowledge.
8. Save/load preserves new state, and legacy saves migrate safely.
9. Performance tests cover high population counts and distant simulation tiers.
10. Regression suite and production build pass; mobile preview is separately smoke-tested before declaring runtime success.

## Recommended implementation sequence
1. Audit and instrument current bed/door/road/farm/fauna/nutrition behavior; add targeted regression tests.
2. Improve utility scoring and road-network demand using existing goal and transport systems.
3. Implement central basin generation and discoverability with deterministic seeded generation.
4. Improve sleep-quality and conditioning feedback using the existing biological development model.
5. Expand inter-clan expedition and knowledge/trade behavior.
6. Profile high-population and mobile workloads; tune only from measured bottlenecks.

## Explicit non-goals
- No duplicate housing, farming, livestock, transportation, or nutrition subsystem.
- No guaranteed pairings, scripted clan stereotypes, forced wars, or guaranteed discoveries.
- No instant technology unlocks or global knowledge.
- No unlimited growth, strength, food, animal reproduction, or free road construction.
- No claim of mobile runtime verification based solely on TypeScript or CI success.
