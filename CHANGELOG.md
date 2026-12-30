# Changelog

## [0.20.0](https://github.com/metelabs/briff/compare/0.19.1...0.20.0) (2026-12-30)


### Features

* **fix:** offer routine npm updates in a pull request of their own ([#132](https://github.com/metelabs/briff/issues/132)) ([6c043af](https://github.com/metelabs/briff/commit/6c043af4f30eb9424982743ebb8946d09cc027e1))


### Bug Fixes

* **alerts:** keep an alert resolved when its record was withdrawn ([#131](https://github.com/metelabs/briff/issues/131)) ([99eb024](https://github.com/metelabs/briff/commit/99eb0246be52a448c8fa83a401a16bfbb382b02a))

## [0.19.1](https://github.com/metelabs/briff/compare/0.19.0...0.19.1) (2026-12-29)


### Bug Fixes

* **alerts:** resolve alerts of packages removed from a scanned repo ([#129](https://github.com/metelabs/briff/issues/129)) ([f91e4cf](https://github.com/metelabs/briff/commit/f91e4cffe2ae255454b61d2a53b4d9ba44f290d8))

## [0.19.0](https://github.com/metelabs/briff/compare/0.18.0...0.19.0) (2026-12-29)


### Features

* **fix:** show briff-fix in the docs and settings ([#127](https://github.com/metelabs/briff/issues/127)) ([fa96eed](https://github.com/metelabs/briff/commit/fa96eed3641cf988f58c074d6d507087ddec5609))

## [0.18.0](https://github.com/metelabs/briff/compare/0.17.2...0.18.0) (2026-12-29)


### Features

* **fix:** open pull requests with the npm fixes Briff found ([#125](https://github.com/metelabs/briff/issues/125)) ([fbcf4de](https://github.com/metelabs/briff/commit/fbcf4def51b226148af202d21a10f109433055c8))

## [0.17.2](https://github.com/metelabs/briff/compare/0.17.1...0.17.2) (2026-12-29)


### Bug Fixes

* **auth:** show the two-factor QR code as an image ([#123](https://github.com/metelabs/briff/issues/123)) ([e58066b](https://github.com/metelabs/briff/commit/e58066bfc164ffa472cfd10ec91cb6992be45541))

## [0.17.1](https://github.com/metelabs/briff/compare/0.17.0...0.17.1) (2026-12-29)


### Bug Fixes

* **security:** read every OSV record and CISA's list from any server ([#121](https://github.com/metelabs/briff/issues/121)) ([19fb694](https://github.com/metelabs/briff/commit/19fb694312ce609b0aa22b9e99a806534f9a1818))

## [0.17.0](https://github.com/metelabs/briff/compare/0.16.0...0.17.0) (2026-12-28)


### Features

* **alerts:** copy a fix as a prompt for a coding agent ([#109](https://github.com/metelabs/briff/issues/109)) ([eba3788](https://github.com/metelabs/briff/commit/eba3788d4fa77e6c66a57d43f488e7b69195048c))
* **auth:** offer two-factor sign-in with an authenticator app ([#115](https://github.com/metelabs/briff/issues/115)) ([29cf2e9](https://github.com/metelabs/briff/commit/29cf2e9fe11de27f0ef98934ba4353f86543b7d2))
* **auth:** remind accounts to verify before their emails stop ([#113](https://github.com/metelabs/briff/issues/113)) ([3835f2c](https://github.com/metelabs/briff/commit/3835f2c3aa4b250d7998ef6e18bdf3ac8281de4c))
* **auth:** sign in and up with GitHub ([#101](https://github.com/metelabs/briff/issues/101)) ([6c1fb0f](https://github.com/metelabs/briff/commit/6c1fb0fa4e7312d557794a8f5c266ef681c8a627))
* **billing:** find subscriptions whose webhooks never arrived ([#114](https://github.com/metelabs/briff/issues/114)) ([e3f4b24](https://github.com/metelabs/briff/commit/e3f4b246e3b076147b90049d252c9c08f5173b8c))
* **billing:** report refunds, close deleted orgs, require a verified email ([#96](https://github.com/metelabs/briff/issues/96)) ([c2c3d89](https://github.com/metelabs/briff/commit/c2c3d8952156b07302c6fe622f8a92572d692e31))
* **email:** confirm delivery addresses and unsubscribe from the bulletin ([#86](https://github.com/metelabs/briff/issues/86)) ([43ccb26](https://github.com/metelabs/briff/commit/43ccb263de61a8919bc4fc3376e8c18266553b28))
* **email:** retry a member's failed mail on its own ([#91](https://github.com/metelabs/briff/issues/91)) ([78420dc](https://github.com/metelabs/briff/commit/78420dcfb3a4e9c6e19914d008af0571ad5df4c4))
* **integrations:** encrypt stored Slack and webhook addresses ([#106](https://github.com/metelabs/briff/issues/106)) ([a2980c2](https://github.com/metelabs/briff/commit/a2980c23e68fa3f1100c6dfc6ad9ba2dda33362a))
* **landing:** say who Briff is for, and correct the announcement drafts ([#98](https://github.com/metelabs/briff/issues/98)) ([3566156](https://github.com/metelabs/briff/commit/356615627475189839b62b17856a03c727ca3d13))
* **mcp:** let coding agents read the open alerts ([#120](https://github.com/metelabs/briff/issues/120)) ([4360f45](https://github.com/metelabs/briff/commit/4360f4540e94328dfcb0e359e686a8bbab36854f))
* **members:** require a verified email to invite on the hosted service ([#108](https://github.com/metelabs/briff/issues/108)) ([ae4ca57](https://github.com/metelabs/briff/commit/ae4ca574560e58af972916349b26afd3d69dcf29))
* **pipeline:** send a short edition in a week with nothing to report ([#112](https://github.com/metelabs/briff/issues/112)) ([5eb2f42](https://github.com/metelabs/briff/commit/5eb2f4297a058da911b29a431a349af61cb33cf8))
* **pipeline:** write the first bulletin right after the first scan ([#104](https://github.com/metelabs/briff/issues/104)) ([d2023e1](https://github.com/metelabs/briff/commit/d2023e1002a51df44017da1153ee4e1fdb1705d1))
* **pipeline:** write the weekly bulletin when the model is not available ([#97](https://github.com/metelabs/briff/issues/97)) ([119cce6](https://github.com/metelabs/briff/commit/119cce600f176500023ede9aa3195307cc88b9dc))
* **scan:** notice repos that are no longer scanned ([#93](https://github.com/metelabs/briff/issues/93)) ([d74f1a7](https://github.com/metelabs/briff/commit/d74f1a7af5d0e83cd772ec610ba7d4f498990cf1))
* **scan:** report files the scanner could not read ([#117](https://github.com/metelabs/briff/issues/117)) ([de52298](https://github.com/metelabs/briff/commit/de5229831b0341d2b65782aafe562bd9badd430c))
* **security:** check versions right after an upload and every four hours ([#77](https://github.com/metelabs/briff/issues/77)) ([5998e95](https://github.com/metelabs/briff/commit/5998e95f7658b7411fdff296813999e4d25d0fe5))
* **security:** let pages run only the scripts they were sent with ([#100](https://github.com/metelabs/briff/issues/100)) ([562ed9b](https://github.com/metelabs/briff/commit/562ed9ba3e319e5894c39cb3baa2c7ffcd63408c))
* **security:** mark advisories known to be exploited and email them the same day ([#111](https://github.com/metelabs/briff/issues/111)) ([c36ba67](https://github.com/metelabs/briff/commit/c36ba67a58600ee9118f24ef9d8ccfb0890a8aa1))
* **security:** tell members when a fixed advisory comes back ([#110](https://github.com/metelabs/briff/issues/110)) ([9ae4d85](https://github.com/metelabs/briff/commit/9ae4d850be7fca614e95e4176c151ecc63b9b6d6))
* **security:** treat malicious releases as critical and isolate org failures ([#94](https://github.com/metelabs/briff/issues/94)) ([e0539fe](https://github.com/metelabs/briff/commit/e0539fe86dce364c7b871c96abcd9d99955ada4f))
* **worker:** run jobs that wait for the model beside the others ([#107](https://github.com/metelabs/briff/issues/107)) ([b98adaf](https://github.com/metelabs/briff/commit/b98adaf8f9df1c19e928f3398285520c820f2103))


### Bug Fixes

* **auth:** resolve the client address behind Cloudflare and tighten request limits ([#72](https://github.com/metelabs/briff/issues/72)) ([8ead38d](https://github.com/metelabs/briff/commit/8ead38d17b12af84404ae7868e5d989a6b072c00))
* **billing:** keep payment details with the owner who pays ([#119](https://github.com/metelabs/briff/issues/119)) ([ad71d96](https://github.com/metelabs/briff/commit/ad71d96e6869d0e0eb7fa002619d96e2198bca2f))
* **deps:** update vulnerable dependencies and pin CI actions ([#81](https://github.com/metelabs/briff/issues/81)) ([55ee299](https://github.com/metelabs/briff/commit/55ee299ca791cb3709ebad56c7ac251c431f0175))
* **email:** send the first scan's summary to Alerts ([#116](https://github.com/metelabs/briff/issues/116)) ([f4c8c32](https://github.com/metelabs/briff/commit/f4c8c320b871056cc8885cde95832d67c6662228))
* **github:** link an installation only for a user who controls it ([#73](https://github.com/metelabs/briff/issues/73)) ([72d54a8](https://github.com/metelabs/briff/commit/72d54a80aaf5b22c76faae09fff957ee2f2171e2))
* **github:** parse each connected repo in its own limited thread ([#75](https://github.com/metelabs/briff/issues/75)) ([2209f5e](https://github.com/metelabs/briff/commit/2209f5e8c69af350d75a548a18f75e94c2eb42c8))
* **pipeline:** keep third-party release text from steering actions and triage ([#83](https://github.com/metelabs/briff/issues/83)) ([37bd6f7](https://github.com/metelabs/briff/commit/37bd6f78f54acdf002d9008f34c77e2ce54e4b0a))
* repair the auth route and the production build ([#76](https://github.com/metelabs/briff/issues/76)) ([c956b29](https://github.com/metelabs/briff/commit/c956b2904cb3658b339614cdbb677c7c0b79d7d5))
* **security:** notify the old address of an email change, quote package names in commands ([#102](https://github.com/metelabs/briff/issues/102)) ([246641e](https://github.com/metelabs/briff/commit/246641ed6fcc671e7f8471b8a5709641d590f969))
* **sources:** share package lookups fairly between orgs ([#92](https://github.com/metelabs/briff/issues/92)) ([81f0a9f](https://github.com/metelabs/briff/commit/81f0a9fab5a80fc393d591dbf886f783bff43392))
* **sources:** stop sending Claude and Dokploy news to every org ([#103](https://github.com/metelabs/briff/issues/103)) ([7024527](https://github.com/metelabs/briff/commit/7024527e962327e745ffb3ba961d42cd23702cfe))

## [0.16.0](https://github.com/metelabs/briff/compare/0.15.1...0.16.0) (2026-11-16)


### Features

* **stack:** pick a stack by hand, per-stream cadence ([#70](https://github.com/metelabs/briff/issues/70)) ([c47aa77](https://github.com/metelabs/briff/commit/c47aa779a8dafc2826204d084e797a702a7f1b4a))

## [0.15.1](https://github.com/metelabs/briff/compare/0.15.0...0.15.1) (2026-11-04)


### Bug Fixes

* **billing:** calm checkout completion; deflake GitHub installation-limit test ([#68](https://github.com/metelabs/briff/issues/68)) ([5130087](https://github.com/metelabs/briff/commit/5130087ae240cdaf534ddc0a0391150c5fcdf722))

## [0.15.0](https://github.com/metelabs/briff/compare/0.14.0...0.15.0) (2026-11-04)


### Features

* **billing:** live Paddle catalog price ids ([#64](https://github.com/metelabs/briff/issues/64)) ([3a30b34](https://github.com/metelabs/briff/commit/3a30b3495f92895b9fb71358438fd6021e7feee0))

## [0.14.0](https://github.com/metelabs/briff/compare/0.13.0...0.14.0) (2026-11-03)


### Features

* **ops:** per-org LLM cost, monthly LLM budget and abuse limits ([#63](https://github.com/metelabs/briff/issues/63)) ([38ad459](https://github.com/metelabs/briff/commit/38ad4596931cd59f7f8ee0a3814a92a48bfe06f2))
* **team:** Slack and webhook delivery, audit log export, Team extras on pricing ([#62](https://github.com/metelabs/briff/issues/62)) ([30ba871](https://github.com/metelabs/briff/commit/30ba871eb352767d76cc84e817483abfc253fff7))


### Bug Fixes

* **alerts:** list every resolved alert the counter counts; GitHub link on public pages ([#59](https://github.com/metelabs/briff/issues/59)) ([d455742](https://github.com/metelabs/briff/commit/d455742a57e3cfe6f05a5e9d774d6d805f8aaa17))
* **billing:** cut Pro to $4 and Team to $12 a month ([#60](https://github.com/metelabs/briff/issues/60)) ([bc7995f](https://github.com/metelabs/briff/commit/bc7995f895b1b33f91a17b93de6ef75aaaf7dfa9))

## [0.13.0](https://github.com/metelabs/briff/compare/0.12.0...0.13.0) (2026-11-02)


### Features

* **docs:** documentation site at /docs ([#56](https://github.com/metelabs/briff/issues/56)) ([b765b8d](https://github.com/metelabs/briff/commit/b765b8daac7f27cfb45293eebe170071f29540bb))
* **landing:** trust-first landing page with product visuals ([#57](https://github.com/metelabs/briff/issues/57)) ([c6f51fb](https://github.com/metelabs/briff/commit/c6f51fb5539a830315ebf011bc7ada486174246b))


### Bug Fixes

* **auth:** /signup route and logo link; feat(alerts): OSV re-check, Resolved section ([#55](https://github.com/metelabs/briff/issues/55)) ([8fd6869](https://github.com/metelabs/briff/commit/8fd68699f7e79261aa8d7164f9185a9f5e646918))

## [0.12.0](https://github.com/metelabs/briff/compare/0.11.0...0.12.0) (2026-11-02)


### Features

* **billing:** payment method, inline checkout, Settings billing; fix chip and previews ([#53](https://github.com/metelabs/briff/issues/53)) ([74bc73d](https://github.com/metelabs/briff/commit/74bc73d19a03678007a74a9b147e17e8ab509283))

## [0.11.0](https://github.com/metelabs/briff/compare/0.10.0...0.11.0) (2026-11-01)


### Features

* **billing:** Paddle checkout, webhooks, subscription sync and plan management ([#51](https://github.com/metelabs/briff/issues/51)) ([034dd28](https://github.com/metelabs/briff/commit/034dd284aa6f93904b87178582b13f5ff281e784))
* **home:** redesign the dashboard with tiles, trend chart and activity ([#52](https://github.com/metelabs/briff/issues/52)) ([1c2d51d](https://github.com/metelabs/briff/commit/1c2d51dc85f2b1df512245e4c6780c35d0e83597))
* **public:** status page, readable replay pages, fuller landing sample ([#49](https://github.com/metelabs/briff/issues/49)) ([cde7442](https://github.com/metelabs/briff/commit/cde744234f968950dc101840bea58a6921e29d52))


### Bug Fixes

* **legal:** name Resend, not Brevo, as the email sub-processor ([#47](https://github.com/metelabs/briff/issues/47)) ([bbb184c](https://github.com/metelabs/briff/commit/bbb184cecd4cc430cfd3f24a5965e44c0fb5fc73))
* **ui:** masonry Stack, no native controls, smooth theme and toast, pricing FAQ ([#50](https://github.com/metelabs/briff/issues/50)) ([0b7b2cc](https://github.com/metelabs/briff/commit/0b7b2cc79b6346be5ef01085cf4ce07973bc34d6))

## [0.10.0](https://github.com/metelabs/briff/compare/0.9.0...0.10.0) (2026-11-01)


### Features

* **legal:** terms, privacy, refunds, DPA summary and security.txt ([#42](https://github.com/metelabs/briff/issues/42)) ([ccf8698](https://github.com/metelabs/briff/commit/ccf8698a71a502c366c3089ba44d0d277464b47c))
* multi-user organisations with invites, roles, org switching and audit ([#46](https://github.com/metelabs/briff/issues/46)) ([33e1c56](https://github.com/metelabs/briff/commit/33e1c56b928188ab61891e4231032566f77ade49))
* plans and limits model, pricing page and billing placeholder ([#44](https://github.com/metelabs/briff/issues/44)) ([f6ad663](https://github.com/metelabs/briff/commit/f6ad66321f0f6504d8f0e0fa96c459d84bd2a06a))

## [0.9.0](https://github.com/metelabs/briff/compare/0.8.0...0.9.0) (2026-11-01)


### Features

* admin organisation table, listed folded minor updates, clickable Good to know repo chips ([#38](https://github.com/metelabs/briff/issues/38)) ([c420bb9](https://github.com/metelabs/briff/commit/c420bb90ecfa66113ba8ad3ff8845fc3cbba0173))
* **alerts:** section bar, re-check and resolved alerts ([#40](https://github.com/metelabs/briff/issues/40)) ([e57eafa](https://github.com/metelabs/briff/commit/e57eafac897466af4e115a2d52da9181330b8096))
* **stack:** repo cards with status and upgrade target instead of the drift table ([#37](https://github.com/metelabs/briff/issues/37)) ([9ca6513](https://github.com/metelabs/briff/commit/9ca651367737ceed636131d929e8d3b114e133ef))
* **ui:** account UI polish, result toasts, one-shot redirect messages ([#36](https://github.com/metelabs/briff/issues/36)) ([0079830](https://github.com/metelabs/briff/commit/0079830a240c5b3e2eb1d0c9fdcaedb070f28e39))

## [0.8.0](https://github.com/metelabs/briff/compare/0.7.3...0.8.0) (2026-11-01)


### Features

* **auth:** password reset, email verification and account settings ([#33](https://github.com/metelabs/briff/issues/33)) ([751729a](https://github.com/metelabs/briff/commit/751729a8e2c19e7136acf9917eadaf62925ac532))
* job failure alerts, health freshness and admin run history ([#34](https://github.com/metelabs/briff/issues/34)) ([1e76977](https://github.com/metelabs/briff/commit/1e769771c40a00b1263ac93c33cdbe810ded6b99))
* **selfhost:** production compose stack, self-hosting guide, smoke test ([#32](https://github.com/metelabs/briff/issues/32)) ([240705a](https://github.com/metelabs/briff/commit/240705ad8be6aaf91b41866cc1523afd7339cb9e))

## [0.7.3](https://github.com/metelabs/briff/compare/0.7.2...0.7.3) (2026-10-30)


### Bug Fixes

* **security:** alert on recently published base image fixes only ([#27](https://github.com/metelabs/briff/issues/27)) ([e1efb5c](https://github.com/metelabs/briff/commit/e1efb5c51552f1ed7e2a89fc2e89350152b7d079))

## [0.7.2](https://github.com/metelabs/briff/compare/0.7.1...0.7.2) (2026-10-29)


### Bug Fixes

* **onboarding:** show organisation repository and stream limits ([#26](https://github.com/metelabs/briff/issues/26)) ([e71faf6](https://github.com/metelabs/briff/commit/e71faf663198ff70ebfcd6b6f7f2aa317579b82c))
* **rss:** accept verified feed bodies served as octet-stream ([#23](https://github.com/metelabs/briff/issues/23)) ([2687e2a](https://github.com/metelabs/briff/commit/2687e2a82e403cdc3e0231449e61982402cebca0))
* **security:** match Actions tag advisories by release ranges ([#25](https://github.com/metelabs/briff/issues/25)) ([f210798](https://github.com/metelabs/briff/commit/f2107980bf6aaf0dd16c8a0ab97dbc863d0aca66))

## [0.7.1](https://github.com/metelabs/briff/compare/0.7.0...0.7.1) (2026-10-28)


### Bug Fixes

* **public:** describe current stack coverage and open signup ([#21](https://github.com/metelabs/briff/issues/21)) ([57789ec](https://github.com/metelabs/briff/commit/57789ec61466268085b96fe5985cac968ffdb34f))

## [0.7.0](https://github.com/metelabs/briff/compare/0.6.3...0.7.0) (2026-10-28)


### Features

* **auth:** open signup with organisation limits ([#16](https://github.com/metelabs/briff/issues/16)) ([70221e8](https://github.com/metelabs/briff/commit/70221e8cc674909c37eca807d1dd366d56cfd46a))
* **platform:** cover Docker base image advisories ([#13](https://github.com/metelabs/briff/issues/13)) ([4e67833](https://github.com/metelabs/briff/commit/4e678333c6e9e3e78cce95740d8bd2e28060b60a))
* **platform:** refresh runtime lifecycle data daily ([#14](https://github.com/metelabs/briff/issues/14)) ([2e012a5](https://github.com/metelabs/briff/commit/2e012a5c9668fb517ee1ecd0e30f3c6b226b7a75))
* **scan:** add Cargo crates.io ecosystem support ([#11](https://github.com/metelabs/briff/issues/11)) ([cdf0290](https://github.com/metelabs/briff/commit/cdf0290f534b1b281c8c9965af8c1dcbb0731f1c))
* **scan:** add Dart and Flutter Pub ecosystem ([#18](https://github.com/metelabs/briff/issues/18)) ([bf8ae95](https://github.com/metelabs/briff/commit/bf8ae9532ae93e5b351ef264d1ff3cb793f482e7))
* **scan:** add Elixir Hex ecosystem support ([#20](https://github.com/metelabs/briff/issues/20)) ([da0536e](https://github.com/metelabs/briff/commit/da0536e1558bd8b7a6bd7f3c9a18d61aafa5a58d))
* **scan:** add Maven and Gradle ecosystem support ([#12](https://github.com/metelabs/briff/issues/12)) ([9773f49](https://github.com/metelabs/briff/commit/9773f49c3a00ddfc1bf9c78bb6bc02d8ccddb98b))
* **scan:** add NuGet ecosystem support ([#17](https://github.com/metelabs/briff/issues/17)) ([f5dc5f4](https://github.com/metelabs/briff/commit/f5dc5f4bd2d0d8b034d1f278e9920a189235c186))
* **scan:** add RubyGems ecosystem support ([#8](https://github.com/metelabs/briff/issues/8)) ([ec06f1c](https://github.com/metelabs/briff/commit/ec06f1c5a694abb1d35506725a5ee80448661edc))
* **scan:** add Swift Package Manager ecosystem ([#19](https://github.com/metelabs/briff/issues/19)) ([85867e1](https://github.com/metelabs/briff/commit/85867e113bcf945a8b5de0ff9a6b3613d57ec21c))
* **scan:** cover GitHub Actions dependencies and advisories ([#9](https://github.com/metelabs/briff/issues/9)) ([056abf1](https://github.com/metelabs/briff/commit/056abf12049fcb93ff92773f5b4bd0e41f0f5b66))
* **sources:** add scoped ecosystem news feeds ([#15](https://github.com/metelabs/briff/issues/15)) ([8438e2c](https://github.com/metelabs/briff/commit/8438e2c98d3d8bd066f48e340c268f35b82ed153))

## [0.6.3](https://github.com/metelabs/briff/compare/0.6.2...0.6.3) (2026-10-26)


### Bug Fixes

* **security:** one advisory per vulnerability, a severity level, release fixes only ([#6](https://github.com/metelabs/briff/issues/6)) ([99bf281](https://github.com/metelabs/briff/commit/99bf281f2bed07f94088826f5f02f6649794fd6c))

## [0.6.2](https://github.com/metelabs/briff/compare/0.6.1...0.6.2) (2026-10-25)


### Bug Fixes

* **db:** make feedback unique per org, user and item ([#3](https://github.com/metelabs/briff/issues/3)) ([da317aa](https://github.com/metelabs/briff/commit/da317aa7122e106b00ecda23d5d891ea55562187))
* **email:** give text the width back on phones ([#1](https://github.com/metelabs/briff/issues/1)) ([0bf0081](https://github.com/metelabs/briff/commit/0bf008185b9114419b520fdf8f8844da256eb327))
* **github:** scan added repos once, from the webhook only ([#4](https://github.com/metelabs/briff/issues/4)) ([216ad5c](https://github.com/metelabs/briff/commit/216ad5c2e6a552d35bb282b22a20ab65b9ae439f))

## [0.6.1](https://github.com/fyunusyildiz/briff/compare/0.6.0...0.6.1) (2026-10-25)


### Bug Fixes

* **links:** point repository links at the metelabs organisation ([#59](https://github.com/fyunusyildiz/briff/issues/59)) ([9d41412](https://github.com/fyunusyildiz/briff/commit/9d4141273a3c699cdb641987e21744d93b4f06f7))

## [0.6.0](https://github.com/fyunusyildiz/briff/compare/0.5.0...0.6.0) (2026-10-25)


### Features

* **landing:** public landing page and replay routes ([#56](https://github.com/fyunusyildiz/briff/issues/56)) ([5f9d8c5](https://github.com/fyunusyildiz/briff/commit/5f9d8c540180f1933125f8bedeeb1fd14cc5b15e))
* **scan:** Composer (Packagist) dependencies end to end ([#55](https://github.com/fyunusyildiz/briff/issues/55)) ([e65f617](https://github.com/fyunusyildiz/briff/commit/e65f617df9958579a32ae9f2e8fbe1701541a8a3))
* **scan:** Go modules end to end ([#58](https://github.com/fyunusyildiz/briff/issues/58)) ([37dfaf2](https://github.com/fyunusyildiz/briff/commit/37dfaf2421947dbbd95ec10eed29fbee9d9dd78f))
* **scan:** Python (PyPI) dependencies end to end ([#57](https://github.com/fyunusyildiz/briff/issues/57)) ([ead36dd](https://github.com/fyunusyildiz/briff/commit/ead36dd6c045039193bc2d27bee3bb384622240e))


### Bug Fixes

* **bulletin:** derive upgrades and lines from the item's affected repos ([#50](https://github.com/fyunusyildiz/briff/issues/50)) ([2a7fe6d](https://github.com/fyunusyildiz/briff/commit/2a7fe6dccb7242840dc2792f63279ec06662f9a9))
* **bulletin:** name the fix in security headlines, command each line that has one ([#49](https://github.com/fyunusyildiz/briff/issues/49)) ([3d815d7](https://github.com/fyunusyildiz/briff/commit/3d815d7233f3c386471493f4b3e472add5457997))

## [0.5.0](https://github.com/fyunusyildiz/briff/compare/0.4.0...0.5.0) (2026-10-24)


### Features

* **alerts:** mark the first-scan backlog as reviewed ([#41](https://github.com/fyunusyildiz/briff/issues/41)) ([a94052f](https://github.com/fyunusyildiz/briff/commit/a94052f1b9e9cd79d882078ca7a1270d2da2aecd))
* **github:** Connect GitHub in onboarding, the Connect repos sheet and Settings ([#47](https://github.com/fyunusyildiz/briff/issues/47)) ([44bed6e](https://github.com/fyunusyildiz/briff/commit/44bed6e5f8db7ebfe43e2c2af7556f4d82c0209e))
* **github:** GitHub App scans repos on install and on every relevant push ([#46](https://github.com/fyunusyildiz/briff/issues/46)) ([1ba631b](https://github.com/fyunusyildiz/briff/commit/1ba631bf2173a7c61439058f734d0c4f2160d290))
* **privacy:** send repo names to the LLM only as per-request aliases ([#37](https://github.com/fyunusyildiz/briff/issues/37)) ([01900de](https://github.com/fyunusyildiz/briff/commit/01900de4e3a08bebedb9d4c1e42b6bec46811124))
* **repos:** remove a repo from the Repos page ([#36](https://github.com/fyunusyildiz/briff/issues/36)) ([3b44854](https://github.com/fyunusyildiz/briff/commit/3b4485404350295d39b4a5c5c6c3bcbd518be37f))
* **repos:** show engines ranges in readable form ([#35](https://github.com/fyunusyildiz/briff/issues/35)) ([1782b4c](https://github.com/fyunusyildiz/briff/commit/1782b4ca92e45be50a3358215b478c9b2791a528))
* **scan:** add --exclude to briff-scan and BRIFF_SCAN_EXCLUDE to scan:local ([#39](https://github.com/fyunusyildiz/briff/issues/39)) ([052ca32](https://github.com/fyunusyildiz/briff/commit/052ca327ac94ec67276437c0690ba1cdac69ac91))
* **settings:** export the org's data and delete the org ([#43](https://github.com/fyunusyildiz/briff/issues/43)) ([5a59fe1](https://github.com/fyunusyildiz/briff/commit/5a59fe1322a6d61c001e23c9da5ddf497578045e))


### Bug Fixes

* **email:** keep the emails readable in Gmail's dark mode ([#42](https://github.com/fyunusyildiz/briff/issues/42)) ([e5fd2e9](https://github.com/fyunusyildiz/briff/commit/e5fd2e9a4f27bbefca0caffb92a7fc116de0ee06))
* **runtimes:** judge EOL and advisories on concrete evidence, not engines ranges ([#40](https://github.com/fyunusyildiz/briff/issues/40)) ([84f2e6d](https://github.com/fyunusyildiz/briff/commit/84f2e6d34dbe6b3c62931b05dbba001caaaf4ef5))
* **security:** keep server modules out of client bundles; guard Server Action exports ([#45](https://github.com/fyunusyildiz/briff/issues/45)) ([ea23788](https://github.com/fyunusyildiz/briff/commit/ea23788d621c6f09efd0b8aaec7c4d16d976df01))

## [0.4.0](https://github.com/fyunusyildiz/briff/compare/0.3.0...0.4.0) (2026-10-24)


### Features

* **home:** overview page at / with stream bulletins, alerts, stack health and repos ([f0462b9](https://github.com/fyunusyildiz/briff/commit/f0462b903f47b71573f5aaf0df0c7a0905779ab2))
* **home:** overview page at / with stream bulletins, alerts, stack health and repos ([dce43a3](https://github.com/fyunusyildiz/briff/commit/dce43a31b8e9680c4d273a6d1cd936d9cb81c75e))
* **ui:** one-time onboarding, Connect repos sheet, footer and offset scrolling ([e426809](https://github.com/fyunusyildiz/briff/commit/e426809f8e7e83f0822bdae679eaedbe54fb0a94))
* **ui:** one-time onboarding, Connect repos sheet, footer, offset scrolling, scan workflow v5 ([a007eb1](https://github.com/fyunusyildiz/briff/commit/a007eb1452b8dcacfeba1a9db35fd2d32333ab6b))


### Bug Fixes

* **bulletin:** readable By repo cards and per-repo steps for summarised actions ([6c22431](https://github.com/fyunusyildiz/briff/commit/6c2243110a8afd343757f9dda9d8dbb046414b16))
* **bulletin:** readable By repo cards and per-repo steps for summarised actions ([4d554ce](https://github.com/fyunusyildiz/briff/commit/4d554cecd27fd495296dcb0584fba24d28d5937b))
* **home:** uncapped 12-week history, each stream's latest bulletin, honest alerts line ([fbef1ab](https://github.com/fyunusyildiz/briff/commit/fbef1abcca7242b53ca9faf9709886cdc28c1287))
* **scan:** install the newest Node.js 22.x in the scan workflow ([9afca91](https://github.com/fyunusyildiz/briff/commit/9afca919841c3f452df39c99926620c33d841776))
* **scan:** move the scan workflow to checkout and setup-node v5 ([21b1c11](https://github.com/fyunusyildiz/briff/commit/21b1c11b41ae1614baa69418cd8039551cc949fe))
* **shell:** close the Connect repos sheet when one of its links is followed ([76cb03b](https://github.com/fyunusyildiz/briff/commit/76cb03b632240bcf53ef4245bb592f03b4134b68))
* **shell:** keep the Connect repos sheet's state in a tested reducer ([817a92d](https://github.com/fyunusyildiz/briff/commit/817a92da88eb320455526efc9ce9bfe7e2e3b921))

## [0.3.0](https://github.com/fyunusyildiz/briff/compare/0.2.1...0.3.0) (2026-10-23)


### Features

* **onboarding:** GitHub Action and local scanner tabs with tokens ([03af171](https://github.com/fyunusyildiz/briff/commit/03af1710529f52b7ff5da8acc01e8656a512f1c5))
* **scan:** briff-scan CLI package and real onboarding tabs ([875f159](https://github.com/fyunusyildiz/briff/commit/875f159a66e0831515bf27f30e37c617f2d41787))
* **scan:** briff-scan CLI package for GitHub Actions and local use ([a941f56](https://github.com/fyunusyildiz/briff/commit/a941f5624ca9e987577cf4a9560694907c51701f))
* **scan:** per-org scan tokens for /api/scan ([575d218](https://github.com/fyunusyildiz/briff/commit/575d2187348c88c13cd10e7eda4729e240d2feea))
* **scan:** per-org scan tokens for /api/scan ([1a78cda](https://github.com/fyunusyildiz/briff/commit/1a78cdaed85faab47069e2f7efd218b96053091c))


### Bug Fixes

* **onboarding:** keep org-id loaders out of the server action module ([fd60c28](https://github.com/fyunusyildiz/briff/commit/fd60c28c943e483dfba758fc2e6e4a1bb2db9c82))

## [0.2.1](https://github.com/fyunusyildiz/briff/compare/0.2.0...0.2.1) (2026-10-23)


### Bug Fixes

* **pipeline:** resolve release upgrade targets per line and from the input ([6cf169a](https://github.com/fyunusyildiz/briff/commit/6cf169a7c03c031d6670cdba6f65206296065528))
* **ui:** design-system tooltip for cut and abbreviated text ([98ca18c](https://github.com/fyunusyildiz/briff/commit/98ca18cc87975f4f583927775fccbef5f4b8bb1a))
* **ui:** one page container and design-system tooltips ([35c8dab](https://github.com/fyunusyildiz/briff/commit/35c8dabe458261a4c9591cc4bb278df7eedf664b))
* **ui:** one page container for the top bar and every page ([a1b6d4f](https://github.com/fyunusyildiz/briff/commit/a1b6d4f747f14eca03175105f5988bc85b0700b7))
* **ui:** show installed versions next to every recommended upgrade ([6c6aba3](https://github.com/fyunusyildiz/briff/commit/6c6aba31804ee6e5f457329cc47f101d55252608))
* **ui:** show installed versions next to every recommended upgrade ([2c88e79](https://github.com/fyunusyildiz/briff/commit/2c88e79778b67b03496900664e52de403827804f))

## [0.2.0](https://github.com/fyunusyildiz/briff/compare/0.1.0...0.2.0) (2026-10-23)


### Features

* app skeleton with schema, auth, health and container image ([684c088](https://github.com/fyunusyildiz/briff/commit/684c0881db1be2a06c26d9a5736fb4bb8e67fe88))
* bulletin calibration (security-only urgent, Vercel split, folding, capped to-do list) ([7a79031](https://github.com/fyunusyildiz/briff/commit/7a7903165115e6f90d99d09a6d82f2b1c691e2eb))
* **bulletin:** bulletin streams, short subjects, English-only copy ([#4](https://github.com/fyunusyildiz/briff/issues/4)) ([f933870](https://github.com/fyunusyildiz/briff/commit/f9338703923a3751afedab54cd3e66d7bcba357f))
* **bulletin:** capped to-do list with deterministic release folding ([c194b80](https://github.com/fyunusyildiz/briff/commit/c194b80b1767c46cb3070b4ab6f6df52ac5b292d))
* **bulletin:** cheaper synthesis, batch LLM calls, model previews, consistent fix versions ([94b5171](https://github.com/fyunusyildiz/briff/commit/94b5171a4c0c4add049224d87d0704d1e829d002))
* **bulletin:** cheaper synthesis, batch LLM calls, model previews, consistent fix versions ([31ad2a9](https://github.com/fyunusyildiz/briff/commit/31ad2a906024328db90f226b6eede86b5fb0593a))
* **bulletin:** list runtime security items as act items with a derived action ([2115940](https://github.com/fyunusyildiz/briff/commit/2115940de394525a199b5d7be4e9517791cfd4a2))
* **collect:** email runtime security items within the hour, without the LLM ([d1a00d0](https://github.com/fyunusyildiz/briff/commit/d1a00d0dc835425714229c6d465961a58857e99a))
* detect and store repo runtimes (runtime layer A1) ([cde3965](https://github.com/fyunusyildiz/briff/commit/cde39659f50ffc8111c0f04cd61846c7fc31effa))
* **email:** rebuild the emails in the Triage design language ([f51ac28](https://github.com/fyunusyildiz/briff/commit/f51ac28bfb88c5b77ce5e2d7e710fd74cc2284bf))
* **email:** rebuild the emails in the Triage design language ([b8130a8](https://github.com/fyunusyildiz/briff/commit/b8130a87196b57b2a6c0a464d941ce3101e67cb7))
* phase 1 foundation — app skeleton, worker, scanner, sources ([b69b9d4](https://github.com/fyunusyildiz/briff/commit/b69b9d42d41b6d40046c6405525c77d8b7a4fe74))
* phase 1 pipeline — security alerts, triage, weekly bulletin, email, web ([1ed3dbd](https://github.com/fyunusyildiz/briff/commit/1ed3dbd93c63f13bbc1314e795806b732068f2c7))
* **replay:** replay incidents through the real pipeline (PHP2Shell, Node.js Oct 2026) ([#15](https://github.com/fyunusyildiz/briff/issues/15)) ([2766b53](https://github.com/fyunusyildiz/briff/commit/2766b53c138088802c99b0fc3ac74f0313a27e71))
* runtime security sources and a same-hour urgent path for runtime advisories ([d22fe50](https://github.com/fyunusyildiz/briff/commit/d22fe5027cbbeabf78f7c681ebe004163485825d))
* **runtimes:** store repo runtimes and match runtime sources ([a681823](https://github.com/fyunusyildiz/briff/commit/a6818237758829ba09eeea62e584c749a4268d9a))
* **scanner:** detect declared runtimes in repos ([48dd309](https://github.com/fyunusyildiz/briff/commit/48dd309c6cc5f0ef2a24054de78156250a1e2c64))
* security alerts, triage, weekly synthesis and email delivery ([e9c9522](https://github.com/fyunusyildiz/briff/commit/e9c9522b6862b4af67da7ad85c54637580895aa7))
* **security:** calm, trustworthy security alerts (backlog vs new, severity threshold, transitive grouping, synthesis-v5) ([d8ec194](https://github.com/fyunusyildiz/briff/commit/d8ec194de406ebfb6bdadc605fb69bfd758d9d9b))
* **security:** separate first-scan backlog, email only critical/high, group transitive alerts ([cf1c9d1](https://github.com/fyunusyildiz/briff/commit/cf1c9d18653d7c3653a037ba8c5ab1f5dd0f86e9))
* source adapters, collect-sources and refresh-packages ([1695a33](https://github.com/fyunusyildiz/briff/commit/1695a33ecd67a5801b4c8fcf42a202c1175d61e9))
* **sources:** add runtime security sources and a GitHub advisories adapter ([6acde0e](https://github.com/fyunusyildiz/briff/commit/6acde0efad6315a56ee9bd8822649ba2039f3b77))
* **sources:** split Vercel from the Next.js service ([b4ebd55](https://github.com/fyunusyildiz/briff/commit/b4ebd5534b1e8f032f404a50e61fc46260487c71))
* **triage:** security-only urgent lane, rule-based pre-release triage ([29bd800](https://github.com/fyunusyildiz/briff/commit/29bd800bcef0625c8afb1613e1433197f3cc9707))
* **ui:** Alerts and Stack pages ([44dcbfc](https://github.com/fyunusyildiz/briff/commit/44dcbfcdfaf8dcd36c85ff272f544a4ae718ab8c))
* **ui:** Alerts and Stack pages ([8a4f4bf](https://github.com/fyunusyildiz/briff/commit/8a4f4bf01ba23c8e5827b41967012d4f7b5aec71))
* **ui:** bulletins list and bulletin page with By item / By repo ([#22](https://github.com/fyunusyildiz/briff/issues/22)) ([d63a149](https://github.com/fyunusyildiz/briff/commit/d63a149da56ab565530f3a6b6ec1dbeefda01b02))
* **ui:** Repos, Streams, Settings, Admin and onboarding ([2874a27](https://github.com/fyunusyildiz/briff/commit/2874a271896e31499eab2dd1b80524dee32ec684))
* **ui:** Repos, Streams, Settings, Admin and onboarding ([6cfcbd9](https://github.com/fyunusyildiz/briff/commit/6cfcbd94e07ee87d1e65a0381c0b67e8aea41e2c))
* **ui:** Triage design system, app shell, logo and login ([#17](https://github.com/fyunusyildiz/briff/issues/17)) ([d893262](https://github.com/fyunusyildiz/briff/commit/d8932627e0e29e575c4a096534938926535c25fd))
* **web:** repos, bulletins, feedback, profile and admin pages ([7278a1d](https://github.com/fyunusyildiz/briff/commit/7278a1ddeafc4cb8b59f087293bae40783b4fca3))
* worker job queue, scheduler and local stack scanner ([de6d7cd](https://github.com/fyunusyildiz/briff/commit/de6d7cdfccd708ac750bb82d1b92b7a79cd7a4bc))


### Bug Fixes

* **bulletin:** alert-only input, on-line fixes only, abort on lost job lock ([e0c3392](https://github.com/fyunusyildiz/briff/commit/e0c3392a0bfff494b5802373af7251b931ffc404))
* **bulletin:** drop sha-tag releases, fold same-story posts, group alert lines ([b4532f1](https://github.com/fyunusyildiz/briff/commit/b4532f12cde0963018541a349b09d6a38f547ac0))
* **bulletin:** drop sha-tag releases, fold same-story posts, group alert lines ([4c571fe](https://github.com/fyunusyildiz/briff/commit/4c571feee6b6b85b77e2c38149a4ec81827dbb7b))
* **bulletin:** guard model text against foreign refs, widen pre-release rule, fold minor releases ([1cec1f3](https://github.com/fyunusyildiz/briff/commit/1cec1f33bdfb1a192dcca82c6a686739efe7f5c0))
* **bulletin:** never show a higher-major fix for a known installed version ([e608d6e](https://github.com/fyunusyildiz/briff/commit/e608d6e95b2337fb3ae69f1e9a2676962b0fafa2))
* **bulletin:** rank folded releases by every member's score, minors included ([5c984e8](https://github.com/fyunusyildiz/briff/commit/5c984e819f4f90d699b533a1558781284484f0d0))
* **bulletin:** ref guard, wider pre-release rule, fold minor releases ([698643b](https://github.com/fyunusyildiz/briff/commit/698643b778e1354361858ed3da8ab13419843377))
* **bulletin:** stable fold hash, resolved fix versions, must-act routing ([8a10375](https://github.com/fyunusyildiz/briff/commit/8a103757a1f1ae1fa58c3483e0331b9dc4db4e60))
* **runtime-match:** reconcile runtime security matches before every urgent pass ([#14](https://github.com/fyunusyildiz/briff/issues/14)) ([fc5e081](https://github.com/fyunusyildiz/briff/commit/fc5e0810f2b32a838f379bafb933c565b7fe1e8c))
* **runtime-urgent:** deliver late matches, heartbeat sends, reconcile edited advisories ([35fe4b3](https://github.com/fyunusyildiz/briff/commit/35fe4b3eee90a839a0ba67a7f084c3fcadd4ab6f))
* **runtime-urgent:** fold one runtime incident into one email block ([#16](https://github.com/fyunusyildiz/briff/issues/16)) ([9881db0](https://github.com/fyunusyildiz/briff/commit/9881db0a3c0bf5c166a17eaf1bfbb01c365b0416))
* **runtime-urgent:** one urgent pass per scan, follow-ups for late repos and released fixes ([#13](https://github.com/fyunusyildiz/briff/issues/13)) ([96bc7ed](https://github.com/fyunusyildiz/briff/commit/96bc7ed1f1cb35ca1febc9a48272a2ebeca9493b))
* **runtimes:** keep the image repository so .NET actions name the real image ([4a7bb83](https://github.com/fyunusyildiz/briff/commit/4a7bb8317aa6321c7da9a13137be27ff36b0c2c9))
* **scanner:** keep digest-pinned images as an unknown version, not latest ([7a43244](https://github.com/fyunusyildiz/briff/commit/7a432443c8ef9a63b0b567226460c6c0aea9097b))
* **security:** honor OSV limit, share affected-version filter, align email preview ([260e36d](https://github.com/fyunusyildiz/briff/commit/260e36d3d13098200bb05ddcd01aa894002d390e))
* **ui:** onboarding header imports the final Logo component ([c1e3253](https://github.com/fyunusyildiz/briff/commit/c1e3253cea0137157d860b7602c7b8c6327f52a4))
* **ui:** onboarding keeps watching scans; repo advisory links stay in scope ([fb83e0f](https://github.com/fyunusyildiz/briff/commit/fb83e0f3f81e9de71671501dbc1692a3cfcc14fa))
* **ui:** per-version directness on Alerts, prerelease order on Stack ([49de919](https://github.com/fyunusyildiz/briff/commit/49de919fee42c36145de661dec609972bcbd2b16))
