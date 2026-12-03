# SocialBrain - API permission and data acquisition audit (Phase 1)

Retrieved: 2026-12-03. Scope: what a small independent startup can lawfully obtain today, per platform, using only official APIs, OAuth and user-provided exports.

## How to read this

Confidence tags used on claims:

- **[V]** Verified (source) - the linked primary page (official docs, terms, changelog) states it.
- **[S]** Secondary source only (press, vendor blog, community repo) - lower confidence.
- **[U]** Unverified / from memory, re-check before relying on it.

**Method limits (important).** From this sandbox, direct page fetches failed for `developer.spotify.com` and `developers.facebook.com` (DNS not allowed), and the search tool refuses `reddit.com` and `redditinc.com`. No primary page was read in full. Every [V] claim rests on a search-engine extract of the linked primary page, not a full read, so exact clause wording and section numbers must be re-checked. All Reddit claims are [S].

## Summary

| Platform | Best route | Social graph available? | Interests available? | Gating | Verdict |
|---|---|---|---|---|---|
| Instagram | User export (JSON) | Export only (followers/following files); API gives counts only | Export: partial [U]; API: none for personal accounts | API is professional-accounts only + App Review + Business Verification | BUILD NOW (user export only) |
| Facebook | User export; Facebook Login for identity | API: only friends who also use our app; export: [U] | `user_likes` behind App Review; export [U] | App Review + Business Verification for anything beyond name/email | BUILD NOW (user export only) |
| Threads | None suitable | No (counts only) | No | `threads_basic` not allowed in consumer apps | NOT VIABLE |
| LinkedIn | User export (CSV); DMA portability API for EEA/CH | Export: Connections.csv; API: only via DMA portability | Skills, positions via export or DMA API | Sign-in is self-serve; everything else partner-only or EEA/CH-only | BUILD NOW (user export only) |
| Spotify | User export (streaming history) | No (counts only) | Yes (listening), but API capped at 5 users | Dev mode: 5 users, Premium owner; extended needs 250k MAU + legal entity | BUILD NOW (user export only) |
| GitHub | REST API + OAuth | Yes (followers/following) | Yes (stars, repos, languages) | None beyond rate limits | BUILD NOW (API) |
| YouTube | OAuth API after Google verification; Takeout as fallback | No people graph; channel subscriptions only | Yes (subscriptions, likes) | OAuth verification, 100-user cap until verified, quota audit | POSSIBLE WITH REVIEW/PARTNERSHIP |
| Reddit | User export (CSV) | No | Export: subscribed subreddits, votes [S] | Public Data API closed to new requests since 2026-10-31; shutting down March 2027 [S] | BUILD NOW (user export only) |

Headline: only GitHub supports the "connect and go" API model today. The planned Spotify and Reddit API connectors are not viable as designed.

---

## 1. Instagram

1. **Routes.** Instagram API with Instagram Login or with Facebook Login, OAuth [V] ([overview](https://developers.facebook.com/documentation/instagram-platform/overview)). User export via Accounts Center "Export your information", JSON or HTML [S] ([guide](https://redact.dev/blog/download-facebook-data)). Meta merged Download/Transfer Your Information into "Export Your Information" with direct transfer to a fixed list of destinations and developer deeplinks; no pull API for arbitrary third parties confirmed [S] ([SCiDA 2026](https://scidaproject.com/2026/04/02/dma-compliance-reports-in-year-three-reading-between-the-many-lines/), [ppc.land](https://ppc.land/metas-2026-dma-report-reveals-whatsapp-ads-a-eu200m-fine-and-a-defiant-stance-on-personalized-advertising/)).
2. **Data.** API serves professional (Business/Creator) accounts; the IG User object is a Business or Creator account [V] ([IG User](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user)). `followers_count` only; no follower/following list endpoint found [V]. Scopes: `instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_messages`, `instagram_business_manage_comments` [V] ([Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login)). Export contains `connections/followers_and_following/followers_1.json` and `following.json`; names and schema drift between exports [S] ([parser repo](https://github.com/cecobask/instagram-unfollowers)). Interest/topic files in the export: [U].
3. **Gating.** Advanced Access (accounts you do not own) needs App Review; Business Verification required for all Advanced Access [V] ([permissions reference](https://developers.facebook.com/docs/permissions)).
4. **Terms.** Meta Platform Terms prohibit using Platform Data to discriminate, for surveillance, and selling/licensing it [V] ([Platform Terms](https://developers.facebook.com/terms/dfc_platform_terms/)). Eligibility-determination ban and "valid consent before building or augmenting user profiles" (effective 2025-02-03): [S] ([ppc.land](https://ppc.land/meta-revamps-platform-terms/)). Deletion: provide a data deletion callback or deletion instructions [V] ([callback docs](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback)). These terms govern API data, not a file the user exports and uploads themselves [U - confirm with counsel].
5. **Changes.** Basic Display API ended 2024-12-04; Meta stated there is no longer an Instagram API for consumer developer apps [V] ([Meta blog](https://developers.facebook.com/blog/post/2024/09/04/update-on-instagram-basic-display-api)). Old scope names deprecated 2025-01-27 [V].
6. **Verdict: BUILD NOW (user export only).** Confirms the prototype choice; personal accounts have no API. Fallback if export format breaks: manual import of handle + self-declared interests.

## 2. Facebook

1. **Routes.** Facebook Login (OAuth, Graph API); user export via the same Accounts Center tool [S].
2. **Data.** `public_profile` and `email` without review [V] ([permissions reference](https://developers.facebook.com/docs/permissions)). `user_friends` returns only friends who also use our app and granted `user_friends` [V] ([User Friends](https://developers.facebook.com/docs/graph-api/reference/user/friends)). `user_likes` exists, requires App Review, allowed use is personalization [V]. Export contents (friends, liked pages, groups): [U], needs a hands-on export.
3. **Gating.** App Review plus Business Verification for Advanced Access; unused permissions lapse after 90 days of user inactivity and must be re-granted [V] ([permissions reference](https://developers.facebook.com/docs/permissions)).
4. **Terms.** As Instagram.
5. **Changes.** No 2026 deprecation of `user_friends`/`user_likes` found [U]. Stability risk: medium (review outcomes are discretionary).
6. **Verdict: BUILD NOW (user export only).** `user_friends` is actually useful to us later (it is exactly "friends already on SocialBrain") but only after App Review; treat as POSSIBLE WITH REVIEW in phase 2. Fallback: first-party network.

## 3. Threads

1. **Routes.** Threads API, OAuth [V] ([get started](https://developers.facebook.com/documentation/threads/get-started)). Export via Accounts Center [U].
2. **Data.** `threads_basic` is required for every endpoint and returns only the app-scoped user's own profile and posts; profile discovery (`threads_profile_discovery`) exposes `follower_count`, not lists [V] ([Threads profiles](https://developers.facebook.com/documentation/threads/threads-profiles)).
3. **Gating.** Advanced Access via App Review + Business Verification; Tech Provider access verification for apps serving others [V] ([access verification](https://developers.facebook.com/documentation/development/release/access-verification.md)).
4. **Terms.** The permission reference limits `threads_basic` to showing a user's own posts inside a business app and states consumer-app use is prohibited [V] ([permissions reference](https://developers.facebook.com/docs/permissions)).
5. **Changes.** Active API; changelog entries through 2026-11-03; profile discovery threshold lowered to 100 followers in April 2026 [V] ([changelog](https://developers.facebook.com/documentation/threads/changelog), [blog](https://developers.facebook.com/blog/post/2026/04/14/whats-new-in-the-threads-api/)).
6. **Verdict: NOT VIABLE.** Publishing-oriented API, no graph, consumer use excluded. Fallback: self-declared handle.

## 4. LinkedIn

1. **Routes.** Sign In with LinkedIn using OpenID Connect (self-serve) [S] ([guide](https://connectsafely.ai/articles/linkedin-api-complete-guide-2026)). User export "Download your data" [V] ([help](https://www.linkedin.com/help/linkedin/answer/50191)). DMA Member Data Portability API, 3-legged OAuth, scope `r_dma_portability_3rd_party` [V] ([Snapshot API](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/shared/member-snapshot-api)).
2. **Data.** Sign-in: basic profile and email only; connections, full profile and search are partner-only [S]. Export: `Connections.csv`, `Positions.csv`, `Skills.csv`; most connection emails are absent because each member controls that [V/S] ([help](https://www.linkedin.com/help/linkedin/answer/50191)). Portability API: profile, posts, invitations, messages, social actions, synced contacts [V] ([help](https://www.linkedin.com/help/linkedin/answer/a6214075)); snapshot domains including CONNECTIONS, POSITIONS, SKILLS, EDUCATION, roughly 60 domains [S] ([community client](https://github.com/microfox-ai/microfox/blob/main/packages/linkedin-member-data-portability/README.md)); changelog limited to last 28 days [S].
3. **Gating.** Portability API works only for members located in the EU/EEA or Switzerland [V] ([help](https://www.linkedin.com/help/linkedin/answer/a6214075)). Third-party scope requires company page and business verification [S]. Member consent lasts up to 1 year, then re-consent [V].
4. **Terms.** API Terms: store profile data only with legally valid member consent [V] ([API Terms](https://www.linkedin.com/legal/l/api-terms-of-use)). Portability Terms: storage with member consent [V] ([Portability Terms](https://www.linkedin.com/legal/l/portability-api-terms)); full prohibited-use list not read [U]. The 24h/48h storage caps and "no combining with other data" rule are documented for Marketing APIs [V] ([restricted uses](https://learn.microsoft.com/en-us/linkedin/marketing/restricted-use-cases?view=li-lms-2026-07)); whether they bind sign-in data is [U] - assume yes.
5. **Changes.** No 2026 breaking change found [U]. Risk: export CSV columns change without notice.
6. **Verdict: BUILD NOW (user export only).** Confirms the prototype. Add the DMA portability API as POSSIBLE WITH REVIEW for EEA/CH users. Fallback: manual CV/skills entry.

## 5. Spotify

1. **Routes.** Web API, OAuth [V]. User export "Download your data": account data, extended streaming history (JSON), library; the Follow file holds counts, not lists [V] ([Understanding your data](https://support.spotify.com/us/article/understanding-your-data/)).
2. **Data.** Since the February 2026 Dev Mode change: `GET /users/{id}` removed; `GET /me` lost `country`, `email`, `explicit_content`, `followers`, `product`; artist objects lost `followers` and `popularity` [V] ([migration guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide), [changelog](https://developer.spotify.com/documentation/web-api/references/changes/february-2026)). Whether top artists/tracks, followed artists and recently played remain available in Development Mode: **could not verify** [U]. No friend graph in any route.
3. **Gating.** Development Mode: owner needs Premium, max 5 authorized users per Client ID (new apps 2026-02-11, existing 2026-03-09) [V/S] ([blog](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security), [TechCrunch](https://techcrunch.com/2026/02/06/spotify-changes-developer-mode-api-to-require-premium-accounts-limits-test-users/)). July 2026 raised Client IDs to 25 per developer with quota shared per account; user cap apparently unchanged [V/S] ([blog](https://developer.spotify.com/blog/2026-07-23-web-api-quota-updates)). Extended quota: established legal entity, launched service, at least 250k MAU, organizations only since 2025-05-15 [V] ([quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes)).
4. **Terms.** No use of the platform or Spotify Content to train ML/AI models; no storing or aggregating Spotify Content beyond what is strictly necessary, never indefinitely [V] ([Developer Terms](https://developer.spotify.com/terms), [Policy](https://developer.spotify.com/policy)). A learned taste-similarity model on API data is at risk under this clause - counsel check.
5. **Changes.** Three restrictive changes in 18 months (2025-05, 2026-02, 2026-07 partial easing). Stability risk: high.
6. **Verdict: BUILD NOW (user export only).** The OAuth connector can serve at most 5 testers, so it cannot be a launch feature; keep it for internal demos only. Fallback: export upload, Last.fm (needs commercial agreement), self-declared artists.

## 6. GitHub

1. **Routes.** REST/GraphQL API via OAuth App or GitHub App [V] ([REST docs](https://docs.github.com/en/rest/users/users)).
2. **Data.** Profile (`read:user` for private fields) [V]; followers/following lists, readable for the authenticated user even with no scopes [V] ([followers](https://docs.github.com/en/rest/users/followers)); starred repos, repos, languages, orgs [U - standard endpoints, not re-read].
3. **Gating.** None. Rate limit 5,000 requests/hour per user token [U].
4. **Terms.** API data must not be used for spam or for selling personal information (for example to recruiters); API abuse can lead to suspension; use must comply with the GitHub Privacy Statement [V] ([AUP s.7](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies), [ToS s.H](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)). No explicit ban on matching/recommendation found [U].
5. **Changes.** None found that affect us [U]. Risk: low.
6. **Verdict: BUILD NOW (API).** Strongest connector. Do not contact followers who are not SocialBrain users. Fallback: public profile URL + manual skills.

## 7. YouTube (Google)

1. **Routes.** YouTube Data API v3, Google OAuth [V] ([auth](https://developers.google.com/youtube/data/guides/authentication)). Google Takeout export [U]. Data Portability API with scopes such as `dataportability.youtube.subscriptions` (Sensitive) and `dataportability.myactivity.youtube` (Restricted) [V] ([scopes](https://developers.google.com/data-portability/user-guide/scopes)).
2. **Data.** `subscriptions.list?mine=true` (1 quota unit), likes via `youtube.readonly` [V] ([subscriptions](https://developers.google.com/youtube/v3/docs/subscriptions/list)). No person-to-person graph. Watch history only via Takeout or the restricted portability scope.
3. **Gating.** Unverified apps are capped at 100 users; sensitive scopes require Google verification [V] ([verification](https://support.google.com/cloud/answer/13464321)). Whether `youtube.readonly` is classed sensitive: [U]. Default quota 10,000 units/day; more requires a compliance audit [V] ([revision history](https://developers.google.com/youtube/data/revision_history)). Restricted scopes require a CASA security assessment [V] ([policy](https://developers.google.com/data-portability/policy)). Portability API is described for EEA users; UK/Switzerland coverage [S].
4. **Terms.** Delete or refresh stored API data after 30 days; delete within 7 days of in-app revocation and within 30 days otherwise; no aggregating authorized data unless visible only to its owner [V] ([Developer Policies](https://developers.google.com/youtube/terms/developer-policies)). Google user data may not be used to train foundational models [V] ([FAQ](https://support.google.com/cloud/answer/13463817)). The aggregation rule may conflict with cross-user matching - counsel check.
5. **Changes.** Granular quota system from 2026-06-01 [V]. Risk: medium.
6. **Verdict: POSSIBLE WITH REVIEW/PARTNERSHIP.** Not in the prototype; add after Google verification. Fallback: Takeout upload.

## 8. Reddit

All [S] - official pages were not reachable.

1. **Routes.** Data API (OAuth); user data-request export (ZIP of CSVs) ([guide](https://takeoutday.org/guides/how-to-export-reddit-data)); Developer Platform (Devvit) for apps that run inside Reddit.
2. **Data.** Export: `posts.csv`, `comments.csv`, `subreddits.csv` (subscriptions), upvoted/downvoted/saved files. No friend graph. Votes can reveal sensitive interests.
3. **Gating.** Since 2025-11-11 every new Data API client needs Reddit approval, including non-commercial ([data365](https://data365.co/blog/reddit-api-pricing)). Reddit announced on 2026-09-30: no new public Data API requests after 2026-10-31, access removal starting 2027-01-12 for unregistered apps, public Data API closed in March 2027; partners with written agreements exempt ([ppc.land](https://ppc.land/reddit-to-halt-public-data-api-access-in-march-2027-as-14-000-apps-register/), [TechRepublic](https://www.techrepublic.com/article/news-reddit-rss-public-api-shutdown/)).
4. **Terms.** Commercial use needs a separate written agreement; no AI/ML training without written approval; delete content that was deleted on Reddit ([summary](https://www.redditapis.com/blogs/reddit-api-commercial-use-licensing-explained-2026)). Exact wording [U].
5. **Changes.** See 3. Stability risk: maximal - the route is ending.
6. **Verdict: BUILD NOW (user export only).** The planned Reddit API connector should be dropped unless the team already holds approved credentials, and even then it expires in 2027. Fallback: self-declared communities.

---

## Other candidates (brief)

| Platform | Finding | Verdict |
|---|---|---|
| X/Twitter | Pay-per-use pricing since 2026-02-06, no standard free tier [S] ([overview](https://postproxy.dev/blog/x-api-pricing-2026/)). Linking an X account to an off-X identifier needs express opt-in consent [V] ([restricted use cases](https://docs.x.com/developer-terms/restricted-use-cases)). Follow-graph endpoint pricing [U]. | POSSIBLE WITH REVIEW/PARTNERSHIP (cost-gated) |
| TikTok | Data Portability API returns data only for EEA and UK users; needs application approval plus Login Kit approval [V] ([guidelines](https://developers.tiktok.com/docs/en/data-portability-api-application-guidelines)). | POSSIBLE WITH REVIEW/PARTNERSHIP |
| Discord | OAuth scopes for identity, guild list, linked accounts; `relationships.read` (friends) requires Discord approval [V] ([OAuth2](https://docs.discord.com/developers/topics/oauth2)). Developer Policy ML clause [U]. | BUILD NOW (API) for identity/guilds; friends not available |
| Strava | Since 2024-11-11, apps may show a user's data only to that user, and AI/model use is barred [S] ([DC Rainmaker](https://dcrainmaker.com/2024/11/stravas-changes-to-kill-off-apps.html)); further tightening in 2026 [S] ([TechRepublic](https://www.techrepublic.com/article/news-strava-api-scraping-crackdown/)). | NOT VIABLE |
| Last.fm | API key; commercial use requires a commercial agreement (partners@last.fm) [V] ([API ToS](https://www.last.fm/api/tos)). | POSSIBLE WITH REVIEW/PARTNERSHIP |
| Bluesky / AT Protocol | OAuth with granular permission scopes live on bsky.social [V] ([scopes](https://atproto.com/guides/scopes)). Public follow graph without partner gating [U]. | BUILD NOW (API) |
| Mastodon / ActivityPub | Per-instance app registration; `read:follows`, `read:accounts`, `profile` scopes [V] ([OAuth scopes](https://docs.joinmastodon.org/api/oauth-scopes)). | BUILD NOW (API) |
| Apple Music | Music User Token gives library, recently played, heavy rotation; endpoints reported unreliable; no token refresh for server apps [V/S] ([docs](https://developer.apple.com/documentation/applemusicapi/get-recently-played-resources.md), [forum](https://developer.apple.com/forums/thread/777549)). Paid developer membership required [U]. No social graph. | POSSIBLE WITH REVIEW/PARTNERSHIP (low value) |
| Google People/Calendar | Sensitive scopes need verification; Limited Use applies to raw and derived data; no foundational-model training [V] ([User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), [FAQ](https://support.google.com/cloud/answer/13463817)). Contacts are third-party data. | POSSIBLE WITH REVIEW/PARTNERSHIP |

## What this means for the architecture

- **Export-import is the primary acquisition path, not a fallback.** Five of eight main platforms are export-only for us. Invest in a robust, versioned parser layer that locates files by name pattern, tolerates schema drift, and has per-platform fixtures.
- **The social graph mostly cannot be imported.** Only GitHub, Bluesky and Mastodon give follow lists by API; Instagram and LinkedIn give them only in exports. The relationship graph must be built first-party (mutual-consent introductions, invites, in-product connections).
- **Never resolve or contact non-users from imported graphs.** Store third-party identifiers hashed, use them only to detect "already on SocialBrain" overlaps, and drop the rest.
- **Parse client-side or in an ephemeral worker** and persist only derived, user-approved signals. This reduces third-party data exposure and retention scope.
- **Per-source provenance on every signal** (platform, route, scope, fetched-at, terms version) so one platform's data can be purged or re-fetched independently (YouTube 30-day refresh, Spotify "not indefinitely", Reddit deleted-content removal).
- **Connector contract must include:** token revocation on disconnect, deletion job (YouTube: within 7 days), Meta data-deletion callback, periodic token validity checks, consent expiry handling (LinkedIn portability: 1 year).
- **Keep ML training corpora separate from platform API data.** Spotify and Google restrict model training; train only on first-party and user-export-derived signals unless counsel clears otherwise.
- **Region-aware connectors.** DMA-driven portability APIs (LinkedIn, TikTok, Google) are worth building only for EEA/CH/UK users; feature-flag them by user region.
- **Native self-declared profile is a required source**, not an optional extra: it is the only signal with no platform dependency.
- **Do not depend on the Spotify or Reddit API in the launch plan.** Keep the Spotify OAuth code path for demos (5 users).

## Legal/regulatory notes to validate with counsel

Issues to check, not legal advice.

- **GDPR Art. 9 inference risk.** Interests, follows, subreddits, votes and listening can reveal or allow inference of sexual orientation, religion, health or political opinion. EU case law treats such inferences as special-category data [U - CJEU C-184/20, from memory]. Check whether explicit consent is needed, and whether sensitive categories should be excluded from matching by design.
- **Third parties in exports.** Followers, connections, message counterparts and synced contacts never consented. Check lawful basis, Art. 14 notice duties, minimisation, and whether the household exemption is lost once we process the file.
- **GDPR Art. 20 portability.** Users may obtain and transmit their own data; check that this covers our export-upload model and that platform user terms do not restrict onward use by the user. ([GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj))
- **DMA Art. 6(9).** Gatekeepers must offer continuous, real-time portability to authorised third parties; this underpins the LinkedIn, TikTok, Google and Meta tools. Check our eligibility, and that the tools are EEA-scoped and can change. ([DMA](https://eur-lex.europa.eu/eli/reg/2022/1925/oj))
- **CCPA/CPRA.** Sensitive personal information limits, profiling and automated decision-making rules, deletion and opt-out rights for California users [U].
- **Platform terms versus user rights.** Whether API terms (Meta consent-before-profiling, YouTube aggregation ban, Spotify ML ban, X off-platform matching consent) reach data the user exported themselves.
- **Age gating.** Minimum age, parental consent thresholds under GDPR Art. 8 and COPPA, and extra duties for a people-recommendation product [U].
- **Automated matching.** Whether recommendations amount to profiling with significant effects (GDPR Art. 22) and what transparency is owed.

## Could not verify (re-check before committing engineering time)

- Spotify: which personalization endpoints remain in Development Mode; whether the 5-user cap is still in force after July 2026.
- Reddit: all official terms and the exact March 2027 date.
- Meta Platform Terms clause numbers; contents of Facebook/Instagram/Threads exports beyond followers/following.
- LinkedIn: full Portability Terms restrictions; verification steps for the third-party scope; exact snapshot domain list.
- GitHub rate limits and starring endpoints; classification of `youtube.readonly`; X follow-endpoint pricing; Discord and Apple licence terms.
