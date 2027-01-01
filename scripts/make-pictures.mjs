// Builds src/shared/pictures-data.ts: the pictures features are told apart by (the left pane, a Stream Deck; the
// deck's own control keys are drawn from src/shared/deck-icons.ts, written here too),
// from Lucide (https://lucide.dev, ISC licence). Only things that can be told apart at a glance: no arrows, letters,
// currencies or variants of one another. Each has Lucide's own tags plus the words below, for finding one by a title.
//   npm pack lucide-static && tar xzf lucide-static-*.tgz
//   node scripts/make-pictures.mjs <that package folder>
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = process.argv[2];
if (!from) {
  console.error("Usage: node scripts/make-pictures.mjs <lucide-static package folder>");
  process.exit(2);
}

/** Lucide's name, and our own words for it (what software work calls it). */
const PICKED = `
activity: monitoring metrics observability
alarm-clock: schedule cron reminder timeout
ambulance: incident emergency hotfix
anchor
antenna: broadcast
anvil: forge build
app-window: window ui page
apple
archive: archiving repertoire
armchair
atom: react
audio-lines: audio sound voice
award: loyalty
axe
baby
backpack
balloon
banana
bandage: patch fix hotfix
banknote: payment payout money
barcode: scan product sku
barrel
baseball
basketball
bath
battery-charging: battery power
beer
bell: notification notifications alert reminder
binoculars: find discover
biohazard
bird
bitcoin: crypto
blend: merge mix
blocks: plugin extension modules
bluetooth
bolt
bomb: crash breaking
bone
book-open: docs documentation guide manual readme
boom-box: radio
bot: agent agents ai llm claude copilot assistant
boxing-glove: fight
brain: ai model learning memory
brick-wall: firewall
bridge: integration bridge adapter
briefcase: business work
broom: cleanup clean tidy unused
bug: error errors bugs defect exception
building: company tenant organisation organization office
bus: queue servicebus messagebus
cake: birthday anniversary
calculator: calculate price pricing sum
calendar-days: calendar date booking appointment
camera: screenshot screenshots photo
candy
car
carrot
cassette-tape
castle
cat
cctv: surveillance watch watching
chart-column: chart analytics analysis statistics report reporting usage dashboard ga
chart-pie: share distribution
chef-hat: recipe
cherry
chess-knight: strategy
church
cigarette
circuit-board: hardware circuit
clapperboard: movie film
clipboard-list: checklist requirements spec
clock: time timing latency slow
cloud: azure aws gcp hosting
clover
code: coding source refactor
coffee: java
cog: worker service engine job
coins: cost costs budget
compass: navigation navigate
cone: construction
construction: wip migration infrastructure
container: docker container image
cookie: consent cookies
cpu: performance processor compute
credit-card: payment payments checkout card vipps klarna
croissant
crown: premium vip
cylinder
database: db sql postgres table data store
diamond
dices: random
dna
dog
donut
door-open: login signin entry onboarding
drama: theatre
drill
drum
droplets: leak
dumbbell: exercise
ear
earth: region regions world
eclipse: dark theme
egg
eraser: erase remove delete gdpr
eye: view visibility preview
factory: factory production
fan
feather: light
fence
ferris-wheel
file-text: document file pdf
film: video
funnel: filter filters filtering
fingerprint-pattern: identity idp auth authentication oauth sso login fingerprint
fire-extinguisher
fish
flag: feature-flag flags toggle toggles
flame: hot fire
flashlight
flask-conical: test tests testing experiment
flower
folder-tree: folder folders directory structure
footprints: trace tracing steps
forklift: logistics
fuel
gamepad-2: game
gauge: performance speed rate limit throttling
gavel: rules policy law compliance
gem
ghost
gift: giftcard present
git-branch: git branch worktree
git-merge: merge
git-pull-request: pr prs
glasses
globe: web website internet map atlas
graduation-cap: learn training lessons
grape
grid-3x3: grid deck keys tiles
guitar
hammer: build builds
handshake: agreement partner
hard-drive: disk storage
headphones: listen
headset: support customer-service csm
heart: favourite favorite wishlist like
heart-pulse: heartbeat heartbeats health healthcheck alive liveness
helicopter
rotate-ccw-clock: history undo rollback
hospital
hotel
hourglass: wait waiting timeout delay
house: home homepage
ice-cream-cone
id-card: profile member membership badge
image: images picture pictures photo
inbox: inbox
joystick
kanban: board jira kanban tasks
kayak
key-round: key secret secrets token credentials
keyboard: keyboard shortcut shortcuts hotkey macro
lamp
landmark: bank government
languages: translation translate i18n language localisation localization
laptop: desktop
laser
layers: layer stack
layout-dashboard: dashboard overview
leaf: green
library: library
life-buoy: help rescue support
lightbulb: idea ideas
lighthouse: seo
link: link links url
list-checks: todo checklist
lock: locked encryption private
luggage: travel
magnet
mail: email mails newsletter
map: maps
map-pin: address location pickup place
medal: loyalty points level
megaphone: marketing campaign announcement
messages-square: chat chats conversation
metronome: tempo
mic: speech dictation voice microphone
microscope: investigate inspect
milk
monitor: screen display
moon: dark night
motorbike
mountain
mouse: click
eighth-notes: song music
network: network networking dns
newspaper: news article
notebook: notes note
nut
orbit
origami
package: package packages parcel delivery nuget npm dependency dependencies
paintbrush: styling css look
paint-roller: redesign theme
palette: colour colors color theme design
panda
paperclip: attachment attachments
party-popper: celebrate launch
paw-print
pen-tool: draw drawing
phone: call
piano
pickaxe
piggy-bank: savings save
pill
pizza
plane: autopilot flight travel
plug: plugin connect connector socket
pocket-knife: utility tools
podium: ranking
popcorn
printer: print
puzzle: plugin integration
pyramid
qr-code
rabbit: rabbitmq
radar: scan detect detection
radio: stream streaming
rainbow
receipt-text: receipt receipts order orders invoice
recycle: reuse retry
refrigerator
rocket: deploy deployment release launch ship
roller-coaster
route: routing router path redirect
rss: feed
ruler: measure size sizes
sailboat
sandwich
satellite: telemetry
scale: balance compare
scissors: split cut trim
screwdriver
scroll-text: log logs logging audit
search: search find lookup query
send: outgoing publish
server: server backend api host
settings: settings config configuration configure options
shell
shield-check: trust trustworthy safe verified security
ship: kubernetes aks cluster helm
shirt: clothes fashion clothing
shopping-bag: commerce ecommerce ecom
shopping-cart: cart basket shopping shop checkout
shovel: digging
shrimp
signpost: navigation menu
siren: alarm alarms alert alerts incident
skull: deprecated dead legacy
sliders-horizontal: tuning adjust modes mode
smartphone: mobile app phone ios android
snail: slow
snowflake: frozen freeze
sofa
speech: speak
spray-can
sprout: grow new
squirrel
star: rating review
stethoscope: diagnose diagnosis debug
store: store stores shop storefront retail
sun: light
sword
swords: fight battle conflict conflicts
syringe: injection
tag: tag tags label price
target: goal
telescope: explore research explore
tent
terminal: terminal cli shell console command
thermometer: temperature
ticket-percent: promotion promotions promo discount offer coupon campaign voucher
ticket: ticket tickets event
timer: timer duration timeout
tornado
tractor
traffic-cone: blocked maintenance
train-front: train
trash: delete remove deletion trash
tree-palm
trees: forest
trophy: win winner
truck: shipping delivery shipment
turtle: slow
tv
umbrella: insurance
unplug: disconnect disconnected connection connections
users: customers customer users people team accounts crm
utensils: food restaurant
vault: keyvault secrets
video
volcano
volleyball
vote: poll
wallet: wallet balance
warehouse: warehouse inventory stock
washing-machine: laundry
watch
big-wave: wave waves stream
webhook: webhook webhooks callback
weight
wheat
whistle
wifi: wireless
wind
wine
workflow: pipeline ci cd actions workflow process
wrench: repair tooling maintenance fix
zap: fast event events trigger function functions lightning
`;

/** The signs on a Stream Deck's control keys (shared/deck.ts), by Lucide's name. */
const DECK = `archive arrow-left arrow-right bell bot building calendar-check chart-column check chevron-left chevron-right circle-check
clapperboard clock crosshair ellipsis eye git-compare git-merge git-pull-request git-pull-request-create-arrow hand house layers layout-grid list-checks
list-todo map message-circle mic octagon-x package pin-off eighth-notes plane play plus rotate-ccw-clock send settings sparkles
square square-kanban sun swords terminal wrench activity chevrons-up-down square-parking circle-parking circle-parking-off panel-bottom chevrons-left-right
arrow-left-to-line gauge scroll-text
clef-treble drum guitar guitar-electric keyboard-music mic-vocal piano pause`;

const nodes = JSON.parse(readFileSync(join(from, "icon-nodes.json"), "utf8"));
const tags = JSON.parse(readFileSync(join(from, "tags.json"), "utf8"));
const version = JSON.parse(readFileSync(join(from, "package.json"), "utf8")).version;
const licence = readFileSync(join(from, "LICENSE"), "utf8").trim();

const lines = [];
const missing = [];
for (const row of PICKED.trim().split("\n")) {
  const [name, own = ""] = row.split(":").map((x) => x.trim());
  if (!nodes[name]) {
    missing.push(name);
    continue;
  }
  const words = (s) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  const mine = [...new Set(words(own))];
  const theirs = [...new Set((tags[name] ?? []).flatMap(words))].filter((w) => !mine.includes(w));
  lines.push(`  ${JSON.stringify(name)}: { own: ${JSON.stringify(mine.join(" "))}, tags: ${JSON.stringify(theirs.join(" "))}, node: ${JSON.stringify(nodes[name].map(([t, { key: _k, ...a }]) => [t, a]))} },`);
}
if (missing.length) {
  console.error(`Not in lucide-static ${version}: ${missing.join(", ")}`);
  process.exit(1);
}
writeFileSync(
  join(root, "src", "shared", "pictures-data.ts"),
  `// Generated by scripts/make-pictures.mjs from lucide-static ${version}. Do not edit.
/*
${licence.replaceAll("*/", "* /")}
*/

/** An SVG element of a picture (24 × 24, drawn as strokes): its tag and attributes. */
export type PictureNode = [tag: string, attrs: Record<string, string>];

/** The pictures by Lucide's name: \`own\`, the words we find it by first; \`tags\`, Lucide's. */
export const PICTURES: Record<string, { own: string; tags: string; node: PictureNode[] }> = {
${lines.join("\n")}
};
`,
);
const signs = DECK.split(/\s+/).sort();
// A few of its icons are not in the node list, only as files.
for (const n of signs) {
  const file = join(from, "icons", `${n}.svg`);
  if (nodes[n] || !existsSync(file)) continue;
  nodes[n] = [...readFileSync(file, "utf8").matchAll(/^ {2}<(\w+) (.*?)\/>/gm)].map(([, tag, attrs]) => [tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]))]);
}
const unknown = signs.filter((n) => !nodes[n]);
if (unknown.length) {
  console.error(`Not in lucide-static ${version}: ${unknown.join(", ")}`);
  process.exit(1);
}
writeFileSync(
  join(root, "src", "shared", "deck-icons.ts"),
  `// Generated by scripts/make-pictures.mjs from lucide-static ${version} (licence: see pictures-data.ts). Do not edit.
import type { PictureNode } from "./pictures-data.ts";

/** The signs on a Stream Deck's control keys (shared/deck.ts), by Lucide's name. */
export const DECK_ICONS = {
${signs.map((n) => `  ${JSON.stringify(n)}: ${JSON.stringify(nodes[n].map(([t, { key: _k, ...a }]) => [t, a]))},`).join("\n")}
} satisfies Record<string, PictureNode[]>;
export type DeckIcon = keyof typeof DECK_ICONS;
`,
);
console.log(`${lines.length} pictures, ${signs.length} deck signs`);
