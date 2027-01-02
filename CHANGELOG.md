# Changelog

## [0.91.0](https://github.com/corekraft/kore/compare/v0.90.1...v0.91.0) (2027-01-02)


### Features

* **agent-runtime:** a start names one grant and the outbound filter adds it, off ([#9851](https://github.com/corekraft/kore/issues/9851)) ([08adac6](https://github.com/corekraft/kore/commit/08adac63c967cdc877988ab3cb487b4074351405)), closes [#9530](https://github.com/corekraft/kore/issues/9530)
* **agent-runtime:** kore-nonprod turns agent-runtime.ticket-work-repeat on ([#9781](https://github.com/corekraft/kore/issues/9781)) ([8e4baaa](https://github.com/corekraft/kore/commit/8e4baaa11f69493f4968f48eb2758e149ffbb8f2)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** platform up passes the host and port of the grant list to the egress gateway, off ([#9850](https://github.com/corekraft/kore/issues/9850)) ([59279fc](https://github.com/corekraft/kore/commit/59279fc28fa8eb7e88903ef327fb0457a9eb5933)), closes [#9717](https://github.com/corekraft/kore/issues/9717)
* **agent-runtime:** the archive of one agent sandbox, a transcript object and a telemetry confirmation ([#9855](https://github.com/corekraft/kore/issues/9855)) ([5f40172](https://github.com/corekraft/kore/commit/5f401729c6edfc446253ad90bbe4986db77acaf2)), closes [#7390](https://github.com/corekraft/kore/issues/7390)
* **agent-runtime:** the chart gives the service its Grants sign-in, behind agent-runtime-grants, off ([#9968](https://github.com/corekraft/kore/issues/9968)) ([c8a00d4](https://github.com/corekraft/kore/commit/c8a00d40f7aaa6d2a8cf1aabe3b5f4a1f018cb25)), closes [#9965](https://github.com/corekraft/kore/issues/9965)
* **agent-runtime:** the Lanes client gives a ticket and takes its result under a consent, off ([#9808](https://github.com/corekraft/kore/issues/9808)) ([331a65c](https://github.com/corekraft/kore/commit/331a65c65b019c92049546a5432948c229077fd8)), closes [#9493](https://github.com/corekraft/kore/issues/9493)
* **agent-runtime:** the service sends the state of each held agent sandbox to Undercurrent, behind a flag that is off ([#9688](https://github.com/corekraft/kore/issues/9688)) ([4bbc716](https://github.com/corekraft/kore/commit/4bbc7167d1491d7e3f4fe5da6880b4096a54ef84)), closes [#9381](https://github.com/corekraft/kore/issues/9381)
* **agent-runtime:** the service signs in to Grants with its ServiceAccount token and no stored secret, behind a flag that is off ([#9854](https://github.com/corekraft/kore/issues/9854)) ([1fdc259](https://github.com/corekraft/kore/commit/1fdc2598583c9c29084332dbf942faf464342f43)), closes [#9834](https://github.com/corekraft/kore/issues/9834)
* **agent-runtime:** the transcript room runs at the start of an agent sandbox, behind the flag agent-runtime.transcript-volume, off ([#9971](https://github.com/corekraft/kore/issues/9971)) ([b87c015](https://github.com/corekraft/kore/commit/b87c015b89c2e459c7cebf49a7d3dd59730c8455)), closes [#9868](https://github.com/corekraft/kore/issues/9868)
* **agent-runtime:** the worker identity port calls Grants, behind a flag that is off ([#9853](https://github.com/corekraft/kore/issues/9853)) ([11283e3](https://github.com/corekraft/kore/commit/11283e38941e93a2731d04fa360e7e5b4225af28)), closes [#9819](https://github.com/corekraft/kore/issues/9819)
* **app-release:** move the nonprod undercurrent release to the images of 7daee1d0 ([#9800](https://github.com/corekraft/kore/issues/9800)) ([bdfb459](https://github.com/corekraft/kore/commit/bdfb4598dd580e348c3d36c05c3057bacfb7c71c)), closes [#8947](https://github.com/corekraft/kore/issues/8947)
* **app-release:** move the nonprod undercurrent release to the images of d21906d6f ([#9600](https://github.com/corekraft/kore/issues/9600)) ([4c0fdda](https://github.com/corekraft/kore/commit/4c0fdda1246d1c058731002452ccf01d32c78425)), closes [#8947](https://github.com/corekraft/kore/issues/8947)
* **cli:** add kore relay judge, which starts the judge of a pull request ([#10174](https://github.com/corekraft/kore/issues/10174)) ([ac85e5c](https://github.com/corekraft/kore/commit/ac85e5cd325ab8c85ad802909cba601ce1b67617))
* **cockpit:** read plan ticket state from GitHub ([#9849](https://github.com/corekraft/kore/issues/9849)) ([3c7042b](https://github.com/corekraft/kore/commit/3c7042b486970bcde7f6eaf951452d4002c29ade)), closes [#6086](https://github.com/corekraft/kore/issues/6086)
* **credential-provider:** the Grants client exchanges its ServiceAccount token for an access token ([#9935](https://github.com/corekraft/kore/issues/9935)) ([295d6ff](https://github.com/corekraft/kore/commit/295d6ff5120da3c63bdda88601d76ba3b729f4b1)), closes [#8395](https://github.com/corekraft/kore/issues/8395)
* **credential-provider:** the Grants client trusts the CA of a file the setting names ([#9888](https://github.com/corekraft/kore/issues/9888)) ([f69f625](https://github.com/corekraft/kore/commit/f69f62583b0ce8ef60a2edc0495d8fa808a84e25)), closes [#8395](https://github.com/corekraft/kore/issues/8395)
* **data-protection:** the OpenBao snapshot job names its Job in the manifest and refuses a foreign name ([#9880](https://github.com/corekraft/kore/issues/9880)) ([5c792a6](https://github.com/corekraft/kore/commit/5c792a6fd41844045732257801a6033e02719784)), closes [#9804](https://github.com/corekraft/kore/issues/9804)
* **data-protection:** the platform chart declares the OpenBao restore ServiceAccount ([#9976](https://github.com/corekraft/kore/issues/9976)) ([68f1885](https://github.com/corekraft/kore/commit/68f1885ef1e82e8ede36b383dbea2960e57b459e)), closes [#1660](https://github.com/corekraft/kore/issues/1660)
* **data-protection:** the restore command refuses when its namespace or ServiceAccount is absent, behind openbao-restore-login, off ([#9901](https://github.com/corekraft/kore/issues/9901)) ([1b9ec8f](https://github.com/corekraft/kore/commit/1b9ec8f0bc9b24b79a20c6722f572b49d1869f93)), closes [#1660](https://github.com/corekraft/kore/issues/1660)
* **evals:** add the command that grades a reviewer on the hostile cases ([#10295](https://github.com/corekraft/kore/issues/10295)) ([f25707b](https://github.com/corekraft/kore/commit/f25707b13fa00cb13b9af2d6241d1681f0ab6d49))
* **grants:** the Grants chart serves only TLS, with a certificate of the local issuer ([#9884](https://github.com/corekraft/kore/issues/9884)) ([c55cf9e](https://github.com/corekraft/kore/commit/c55cf9eb6b3870b280ad43f4f9e66b67f6b79386)), closes [#8395](https://github.com/corekraft/kore/issues/8395)
* **grants:** the readiness group includes the database health ([#9973](https://github.com/corekraft/kore/issues/9973)) ([c6a82c5](https://github.com/corekraft/kore/commit/c6a82c51f08375c839fb1fbe22edf91738ba2f7c)), closes [#9908](https://github.com/corekraft/kore/issues/9908)
* **harness:** a red group run makes each commit it covers red ([#10338](https://github.com/corekraft/kore/issues/10338)) ([88a666a](https://github.com/corekraft/kore/commit/88a666a158e384c71968f9e656266f15194b4e34))
* **harness:** add merge-time report, which prints the time from push to merge ([#10314](https://github.com/corekraft/kore/issues/10314)) ([9ec9c5c](https://github.com/corekraft/kore/commit/9ec9c5c2bc751a3aea868d7950937e8b15da4e53))
* **harness:** add the pr test command and name its paths in the help ([#10339](https://github.com/corekraft/kore/issues/10339)) ([5ec1e90](https://github.com/corekraft/kore/commit/5ec1e90bc492cc9ef84d990877c35bcb2ce761a2))
* **harness:** attach a test result to its pull request ([#10353](https://github.com/corekraft/kore/issues/10353)) ([b06c5a1](https://github.com/corekraft/kore/commit/b06c5a12d963abdbd106388c3b61f1878cbfd185))
* **harness:** declare the main-group-run flag, which is off ([#10316](https://github.com/corekraft/kore/issues/10316)) ([e0e5f7e](https://github.com/corekraft/kore/commit/e0e5f7ed293e59caa590350bd98eb644c66f3c0e))
* **harness:** keep one stream for each open pull request behind factory-merge ([#10348](https://github.com/corekraft/kore/issues/10348)) ([d42387f](https://github.com/corekraft/kore/commit/d42387fa406c0c4febbc411ab8d6aa8250586ab8))
* **harness:** name the Kotlin jobs that a change needs ([#10246](https://github.com/corekraft/kore/issues/10246)) ([635df32](https://github.com/corekraft/kore/commit/635df32e520ecf919eb8d4efc34f6a47fee4d462))
* **harness:** order the changes that can be the cause of a red group run ([#10325](https://github.com/corekraft/kore/issues/10325)) ([cd8e508](https://github.com/corekraft/kore/commit/cd8e508aeec08a6281ac233158fac182d0bad4c1))
* **harness:** pick the commit for the next group run ([#10308](https://github.com/corekraft/kore/issues/10308)) ([af456e9](https://github.com/corekraft/kore/commit/af456e9ef221c519bbd12a2028f60750199fe643))
* **harness:** quick checks cover static checks, knowledge base and changed sources ([#9821](https://github.com/corekraft/kore/issues/9821)) ([8c54804](https://github.com/corekraft/kore/commit/8c548049ad769b79bf1afa3c3b5505616a045f0f)), closes [#9558](https://github.com/corekraft/kore/issues/9558)
* **harness:** read the check events of one pull request behind factory-merge ([#10322](https://github.com/corekraft/kore/issues/10322)) ([1c87d7c](https://github.com/corekraft/kore/commit/1c87d7cbff130bd409500f8b591ab23793718106))
* **harness:** read the GitHub requests of each merge from the call log ([#10321](https://github.com/corekraft/kore/issues/10321)) ([1fea88f](https://github.com/corekraft/kore/commit/1fea88fb7a89b4de1efebd137bb9787b919cda24))
* **harness:** read the time from push to merge of merged pull requests ([#10287](https://github.com/corekraft/kore/issues/10287)) ([9e9cd9c](https://github.com/corekraft/kore/commit/9e9cd9c14993eb3e72a979f7c32aafc64b4296a4))
* **harness:** refuse a held, busy or unread cockpit post before dispatch ([#9936](https://github.com/corekraft/kore/issues/9936)) ([90f3a10](https://github.com/corekraft/kore/commit/90f3a10f442ca2c7d258c7466a2ed85c58e9030c)), closes [#8199](https://github.com/corekraft/kore/issues/8199)
* **harness:** refuse a kill of the user service, a parent read and loginctl kill-session ([#9889](https://github.com/corekraft/kore/issues/9889)) ([1b1a4ce](https://github.com/corekraft/kore/commit/1b1a4ce2ef4089d1b3cc1249e70e1537624cccc2)), closes [#9864](https://github.com/corekraft/kore/issues/9864)
* **harness:** refuse a ticket pr from-result cannot take before a sandbox starts ([#9839](https://github.com/corekraft/kore/issues/9839)) ([c77fb5b](https://github.com/corekraft/kore/commit/c77fb5b58df616870bdf7634b085a74112c8ccfd)), closes [#9793](https://github.com/corekraft/kore/issues/9793)
* **harness:** rerun a failed test once, and a pass is a chance failure ([#10355](https://github.com/corekraft/kore/issues/10355)) ([26e46cf](https://github.com/corekraft/kore/commit/26e46cf108c6071ecd727fb44150aa45df211bb2))
* **harness:** say if a change is live ([#10327](https://github.com/corekraft/kore/issues/10327)) ([6817386](https://github.com/corekraft/kore/commit/68173864a59e453c5b4c2e757015ec3ea2be4644))
* **harness:** say when the machine has no room ([#10285](https://github.com/corekraft/kore/issues/10285)) ([e2eb829](https://github.com/corekraft/kore/commit/e2eb82954eede8db980e19fb0bbbb4d20a156872))
* **harness:** stop a chance failure from blocking, and open a ticket on the third ([#10360](https://github.com/corekraft/kore/issues/10360)) ([27a3d69](https://github.com/corekraft/kore/commit/27a3d696a187e05070d0021a08de9487d82f8224))
* **harness:** write a result for one commit ([#10324](https://github.com/corekraft/kore/issues/10324)) ([bc79fc6](https://github.com/corekraft/kore/commit/bc79fc6e7b87f5b68d1707de2d06e140fb96e0e3))
* **harness:** write the result of the related tests of a branch ([#10334](https://github.com/corekraft/kore/issues/10334)) ([ee700f5](https://github.com/corekraft/kore/commit/ee700f592940d7a9cafc33c2041b321cd5a47980))
* **host-node:** the gh wrapper refuses the watch commands and logs each call ([#10162](https://github.com/corekraft/kore/issues/10162)) ([5521704](https://github.com/corekraft/kore/commit/552170440a2afb0dbec7c90b1f4cc9e310e7e83a))
* **identity:** add the agent-runtime and credential-provider service clients, off by default ([#9891](https://github.com/corekraft/kore/issues/9891)) ([dfe275b](https://github.com/corekraft/kore/commit/dfe275b6bdebfb159078d8703257d8019263ea9f)), closes [#8395](https://github.com/corekraft/kore/issues/8395) [#8395](https://github.com/corekraft/kore/issues/8395)
* **identity:** add the person client kore-lanes-person behind lanes-person-sign-in ([#10267](https://github.com/corekraft/kore/issues/10267)) ([7e15e3e](https://github.com/corekraft/kore/commit/7e15e3e13518b1c25e6073aa52a689b685c530ca))
* **identity:** gate the Lanes owner role behind lanes-person-sign-in ([#10169](https://github.com/corekraft/kore/issues/10169)) ([613ab62](https://github.com/corekraft/kore/commit/613ab6278bdb1ecf439402c2538745d4d636f043))
* **identity:** only the owner holds open-lane, and the render refuses an agent that names it ([#10149](https://github.com/corekraft/kore/issues/10149)) ([59c486b](https://github.com/corekraft/kore/commit/59c486b9785cf0a40eb929566c7ab77faeccd90f))
* **identity:** the credential provider gets its chart, behind a flag that is off ([#9734](https://github.com/corekraft/kore/issues/9734)) ([8133361](https://github.com/corekraft/kore/commit/813336165e2dc2c8d94025d5872d9e347a984c97)), closes [#9533](https://github.com/corekraft/kore/issues/9533)
* **identity:** the local test clients take accept-work and recommend ([#10178](https://github.com/corekraft/kore/issues/10178)) ([83ed5c0](https://github.com/corekraft/kore/commit/83ed5c02f6bf50fbf27b051b57204b2b72893b3d))
* **lanes-proof:** add the modules of the up code beside up.ts, unused until the next change ([#10341](https://github.com/corekraft/kore/issues/10341)) ([3c22c58](https://github.com/corekraft/kore/commit/3c22c58d6b60db7a16987f7616836ca157553257))
* **lanes-proof:** issue test tokens from an identity mock that Lanes trusts ([#10172](https://github.com/corekraft/kore/issues/10172)) ([cafa8cb](https://github.com/corekraft/kore/commit/cafa8cb93829a7cd751934b4796c6752394b5429))
* **lanes-proof:** record each user's calls and answers as one Markdown text ([#10315](https://github.com/corekraft/kore/issues/10315)) ([fd3ae04](https://github.com/corekraft/kore/commit/fd3ae04d72bd81bcf200c8dc9e558438f6b56c74))
* **lanes-proof:** serve test issues from a GitHub mock that Lanes reads ([#10306](https://github.com/corekraft/kore/issues/10306)) ([03e9d5b](https://github.com/corekraft/kore/commit/03e9d5bce8c8fab5a8d7fde25d6a150ce3f753fc))
* **lanes-proof:** start Lanes at one commit in Docker Compose ([#10153](https://github.com/corekraft/kore/issues/10153)) ([78303ca](https://github.com/corekraft/kore/commit/78303ca02e0c947bfcc9a10effef93a63ba2020a))
* **lanes-proof:** stop one named run with down &lt;run name&gt; ([#10301](https://github.com/corekraft/kore/issues/10301)) ([b633b3d](https://github.com/corekraft/kore/commit/b633b3d9e3f532d592b994b18125ba586add7104))
* **lanes-proof:** write the example goal with kore lanes-proof up --example ([#10319](https://github.com/corekraft/kore/issues/10319)) ([54d288f](https://github.com/corekraft/kore/commit/54d288f126c92163423110cbfcda23fc875c2449))
* **lanes:** accept a Wayfinder slice into its copy behind lanes-wayfinder ([#10342](https://github.com/corekraft/kore/issues/10342)) ([5217252](https://github.com/corekraft/kore/commit/5217252194cd03c50750dab9666d19b581b33666))
* **lanes:** add the lanes-wayfinder flag and its GET /wayfinder route ([#10143](https://github.com/corekraft/kore/issues/10143)) ([d79cafb](https://github.com/corekraft/kore/commit/d79cafb981d306f3c0d5648c8af672fb6caddee4))
* **lanes:** add the read-only lanes-shadow comparison command ([#9843](https://github.com/corekraft/kore/issues/9843)) ([d0c1fc6](https://github.com/corekraft/kore/commit/d0c1fc6c6dee364c47beb3e6e1c3bbc4f4dc24bc)), closes [#7475](https://github.com/corekraft/kore/issues/7475)
* **lanes:** build the packet of a turn from its goal brief, slice and handoffs ([#10141](https://github.com/corekraft/kore/issues/10141)) ([17dcd3a](https://github.com/corekraft/kore/commit/17dcd3ab915c9302f8b4be3a921ff5a62339b32a))
* **lanes:** create a Wayfinder goal and list a product's goals ([#10345](https://github.com/corekraft/kore/issues/10345)) ([9fcce82](https://github.com/corekraft/kore/commit/9fcce8281dcdeaf1f0d6c0edc799d69c964bbac1))
* **lanes:** end a claim on merge or when the sandbox is gone ([#9958](https://github.com/corekraft/kore/issues/9958)) ([823a5aa](https://github.com/corekraft/kore/commit/823a5aa8ee08fde2e952f6c16c59af6cf1c025b5)), closes [#7471](https://github.com/corekraft/kore/issues/7471)
* **lanes:** exchange the projected token for the agent-runtime caller ([#9788](https://github.com/corekraft/kore/issues/9788)) ([e81cc52](https://github.com/corekraft/kore/commit/e81cc5225726614c0384ab5e51df927098ebd1b4)), closes [#9405](https://github.com/corekraft/kore/issues/9405)
* **lanes:** give the next slice of a goal ([#10336](https://github.com/corekraft/kore/issues/10336)) ([26f5b9c](https://github.com/corekraft/kore/commit/26f5b9c7e0bb6da1b8a8bdd4e1e3c6812bdd3a5b))
* **lanes:** give the reason for the next slice ([#10361](https://github.com/corekraft/kore/issues/10361)) ([60f744a](https://github.com/corekraft/kore/commit/60f744aa248b9284a38639cda0dae0eee9e78b33))
* **lanes:** keep queue orders, slots and grant times in the Lanes database, behind lanes-weights ([#9856](https://github.com/corekraft/kore/issues/9856)) ([0bcdece](https://github.com/corekraft/kore/commit/0bcdecece7550229163ab51e1c9160816f9c9323)), closes [#9375](https://github.com/corekraft/kore/issues/9375)
* **lanes:** Lanes gives a ticket to an agent sandbox and takes its result, behind an off flag ([#9835](https://github.com/corekraft/kore/issues/9835)) ([b1b3ff1](https://github.com/corekraft/kore/commit/b1b3ff12f2922c89b9178b4bb92c7b313804e1ef)), closes [#9514](https://github.com/corekraft/kore/issues/9514)
* **lanes:** Lanes has its app record and database claim on kore-local ([#9831](https://github.com/corekraft/kore/issues/9831)) ([5b25a48](https://github.com/corekraft/kore/commit/5b25a484971f999553cbcc9a243c9cbc7af64407)), closes [#9380](https://github.com/corekraft/kore/issues/9380)
* **lanes:** Lanes keeps weights, the event stream and the audit trail in PostgreSQL, behind lanes-weights ([#9833](https://github.com/corekraft/kore/issues/9833)) ([4d4c5c7](https://github.com/corekraft/kore/commit/4d4c5c7f8608a7ae7eda4e92800757e3c2e6e7ff)), closes [#8624](https://github.com/corekraft/kore/issues/8624)
* **lanes:** Lanes pushes each subject to Undercurrent behind an off flag, and refuses a request title that holds a secret ([#9836](https://github.com/corekraft/kore/issues/9836)) ([98ec247](https://github.com/corekraft/kore/commit/98ec2476637529f5d75ae7a46dbb6078cdd5bc37)), closes [#7528](https://github.com/corekraft/kore/issues/7528)
* **lanes:** Lanes reads GitHub with no credential, keeps a round for 5 minutes and shows its age, behind lanes-claims ([#9832](https://github.com/corekraft/kore/issues/9832)) ([5e66343](https://github.com/corekraft/kore/commit/5e66343cac097797d3120c55111cca6d026d0357)), closes [#9641](https://github.com/corekraft/kore/issues/9641)
* **lanes:** list the outside issues that wait for a decision ([#10357](https://github.com/corekraft/kore/issues/10357)) ([7738b83](https://github.com/corekraft/kore/commit/7738b837d10b57756d7daf1ea5a2ef3d81a296b5))
* **lanes:** move a request to grilling and specced, and close it with one reason ([#9917](https://github.com/corekraft/kore/issues/9917)) ([3be9425](https://github.com/corekraft/kore/commit/3be9425abb5d2fac3abb323b0e19b8f2b2541a0c)), closes [#7488](https://github.com/corekraft/kore/issues/7488)
* **lanes:** name each kind of change and the fields it needs ([#10284](https://github.com/corekraft/kore/issues/10284)) ([53972e0](https://github.com/corekraft/kore/commit/53972e05c63d243f8d7a628b4e84cd32584336fa))
* **lanes:** one slow or ended event stream caller never holds up the others ([#9966](https://github.com/corekraft/kore/issues/9966)) ([3d61c9b](https://github.com/corekraft/kore/commit/3d61c9b3407e7acf3d8f23f69c6c8978f58ed5c3)), closes [#8977](https://github.com/corekraft/kore/issues/8977)
* **lanes:** open the lane of a product and lock its goal ([#10344](https://github.com/corekraft/kore/issues/10344)) ([1761655](https://github.com/corekraft/kore/commit/1761655a2f76f8b3c7cf21f64da3667dabfefb92))
* **lanes:** read blocked-by links within 15 calls each hour ([#9844](https://github.com/corekraft/kore/issues/9844)) ([e9c30c3](https://github.com/corekraft/kore/commit/e9c30c364c2a9842b7f0e4444f84e2ff76c665f3)), closes [#8729](https://github.com/corekraft/kore/issues/8729)
* **lanes:** read the sub-issues, open pull requests and asks once each hour ([#9841](https://github.com/corekraft/kore/issues/9841)) ([427d1e9](https://github.com/corekraft/kore/commit/427d1e9a1889037c16ee9d859c271bc08a462fad)), closes [#8728](https://github.com/corekraft/kore/issues/8728)
* **lanes:** read the timeline of a request through the API ([#9959](https://github.com/corekraft/kore/issues/9959)) ([ae8fb30](https://github.com/corekraft/kore/commit/ae8fb30ecea29a169c483c77f3469ff783aba109)), closes [#7559](https://github.com/corekraft/kore/issues/7559)
* **lanes:** record spend entries through POST /spend with an append-only store and fake spend source ([#9915](https://github.com/corekraft/kore/issues/9915)) ([18a8938](https://github.com/corekraft/kore/commit/18a8938c57d609e8d59292dbc8a91c51d646a0f5)), closes [#7493](https://github.com/corekraft/kore/issues/7493)
* **lanes:** refuse a reused Wayfinder change key with another body ([#10296](https://github.com/corekraft/kore/issues/10296)) ([4445495](https://github.com/corekraft/kore/commit/44454954abea2bb7b4fd6921d01f8d48970dfd96))
* **lanes:** show the weight and the share of a product on its page ([#9977](https://github.com/corekraft/kore/issues/9977)) ([ca3e249](https://github.com/corekraft/kore/commit/ca3e249f9b903aa113c6de997a3db00d783d84ea)), closes [#7527](https://github.com/corekraft/kore/issues/7527)
* **lanes:** start a slice with its accepted text ([#10337](https://github.com/corekraft/kore/issues/10337)) ([708edb2](https://github.com/corekraft/kore/commit/708edb209b7ffc662de1fe01fdaa4d0d70e0462d))
* **lanes:** store each Wayfinder change in a log that only grows ([#10170](https://github.com/corekraft/kore/issues/10170)) ([55a4587](https://github.com/corekraft/kore/commit/55a458759426984a9837000dc081195938f6b7dc))
* **lanes:** the linked issues read keeps to its repository and marks one unreadable pull request ([#9951](https://github.com/corekraft/kore/issues/9951)) ([72c9d68](https://github.com/corekraft/kore/commit/72c9d6848ad9858f3c0dcaad46d7efede0034c55)), closes [#9421](https://github.com/corekraft/kore/issues/9421)
* **lanes:** the MCP read tools for weights and queues ([#9899](https://github.com/corekraft/kore/issues/9899)) ([7288b5d](https://github.com/corekraft/kore/commit/7288b5dc1f01e3aaae7661e434c87355f9f90624)), closes [#7556](https://github.com/corekraft/kore/issues/7556)
* **lanes:** the MCP tools to ask for the next claim and to give a claim back ([#9974](https://github.com/corekraft/kore/issues/9974)) ([71f0051](https://github.com/corekraft/kore/commit/71f0051ed21d9f8cebb549ca4c0f66cf10ac9df5)), closes [#7557](https://github.com/corekraft/kore/issues/7557)
* **lanes:** the MCP tools to set a weight and order a queue ([#9963](https://github.com/corekraft/kore/issues/9963)) ([ce261dd](https://github.com/corekraft/kore/commit/ce261dd63067f267bd49a18a33c016affd274425)), closes [#7491](https://github.com/corekraft/kore/issues/7491)
* **lanes:** the numbers call shows the spend of a product ([#9964](https://github.com/corekraft/kore/issues/9964)) ([3ca6f49](https://github.com/corekraft/kore/commit/3ca6f49181a6af05b2631cc13284dbd3312b9fe0)), closes [#7495](https://github.com/corekraft/kore/issues/7495)
* **lanes:** the owner sets the worker slots, with an audit entry ([#9950](https://github.com/corekraft/kore/issues/9950)) ([a7e9bf4](https://github.com/corekraft/kore/commit/a7e9bf4173a99579250adfaa2348a1389bd0283b)), closes [#7481](https://github.com/corekraft/kore/issues/7481)
* **lanes:** the page of a product with its requests and the timeline of each request ([#9956](https://github.com/corekraft/kore/issues/9956)) ([5ce1d75](https://github.com/corekraft/kore/commit/5ce1d75567c070c59bcfff9aec93eedac37bf8b0)), closes [#7526](https://github.com/corekraft/kore/issues/7526)
* **lanes:** the push job asks LineFieldsReader for the line fields ([#9900](https://github.com/corekraft/kore/issues/9900)) ([f92b54a](https://github.com/corekraft/kore/commit/f92b54a6f3b649c48d28e0dd08b58fd582dca40d)), closes [#9845](https://github.com/corekraft/kore/issues/9845)
* **lanes:** the queue reads the open leaves with their labels from the GitHub list call ([#9829](https://github.com/corekraft/kore/issues/9829)) ([7f8f987](https://github.com/corekraft/kore/commit/7f8f9870983ed5a13b24b79337f52d4bdd5fedfe)), closes [#9640](https://github.com/corekraft/kore/issues/9640)
* **lanes:** the rules engine with dry-run lines and one firing for each event ([#9954](https://github.com/corekraft/kore/issues/9954)) ([34a3530](https://github.com/corekraft/kore/commit/34a3530757ab80c9e6a3ceecd5c6ce9fa331a211)), closes [#7507](https://github.com/corekraft/kore/issues/7507)
* **lanes:** the timeline store, and one function that adds a line of at most 160 characters ([#9930](https://github.com/corekraft/kore/issues/9930)) ([b08180b](https://github.com/corekraft/kore/commit/b08180b7f8caaf7624330a995468c6547b15be41)), closes [#7492](https://github.com/corekraft/kore/issues/7492)
* **lanes:** the weights call shows the share and the real share of each product ([#9961](https://github.com/corekraft/kore/issues/9961)) ([ee80dbe](https://github.com/corekraft/kore/commit/ee80dbe3e0f9ef79044e72c9e8094240b2ea8a9c)), closes [#7555](https://github.com/corekraft/kore/issues/7555)
* **platform:** an alert rule for a Job that failed ([#9869](https://github.com/corekraft/kore/issues/9869)) ([9203a43](https://github.com/corekraft/kore/commit/9203a43bd3ad30ccada21ebb2db96254695e7893)), closes [#9489](https://github.com/corekraft/kore/issues/9489)
* **platform:** platform up names the components it leaves to Argo CD ([#9995](https://github.com/corekraft/kore/issues/9995)) ([13a3f8a](https://github.com/corekraft/kore/commit/13a3f8a9e54249149a1e1c3c6f732ea654a2c55a)), closes [#9413](https://github.com/corekraft/kore/issues/9413)
* **platform:** read the shared version from the environment file ([#10307](https://github.com/corekraft/kore/issues/10307)) ([723c997](https://github.com/corekraft/kore/commit/723c997233435654d9aba96e8b021f05bace6009))
* **relay:** print the open slices of a parent issue that no open blocker holds ([#10142](https://github.com/corekraft/kore/issues/10142)) ([d381f2f](https://github.com/corekraft/kore/commit/d381f2f328add75acf070dd8e3de4dd740873276))
* **relay:** start one turn of a slice in its own worktree ([#10147](https://github.com/corekraft/kore/issues/10147)) ([6723b43](https://github.com/corekraft/kore/commit/6723b437dba4e5ba36155eebfd75ce1ad790de44))
* **relay:** start the judge of a pull request with its runtime proof ([#10171](https://github.com/corekraft/kore/issues/10171)) ([748383b](https://github.com/corekraft/kore/commit/748383b9e118cfd75ec519b36f3952a9c7efb0e1))
* **relay:** start the turns that a finish frees, once each ([#10239](https://github.com/corekraft/kore/issues/10239)) ([5c3c6dc](https://github.com/corekraft/kore/commit/5c3c6dcb90a8df0c96f344081d136646110db57d))
* **release:** a release accepts a green group run when the flag is on ([#10346](https://github.com/corekraft/kore/issues/10346)) ([9acbd82](https://github.com/corekraft/kore/commit/9acbd82b836b5e57b9b690f4c16f8d23166b36ab))
* **release:** the chart publish list names every Argo CD configuration chart ([#9988](https://github.com/corekraft/kore/issues/9988)) ([53498eb](https://github.com/corekraft/kore/commit/53498ebdba17108251243f109330f9ee94f14930)), closes [#10014](https://github.com/corekraft/kore/issues/10014)
* **release:** the release job scans each built image in audit mode ([#9914](https://github.com/corekraft/kore/issues/9914)) ([cd37dd2](https://github.com/corekraft/kore/commit/cd37dd2d7ec7964c589d4e5a1bebdb1c7e5c8611)), closes [#9048](https://github.com/corekraft/kore/issues/9048)
* **secrets:** the first-value gate reads each drill record for its own environment, behind the secrets-api flag that is off ([#9885](https://github.com/corekraft/kore/issues/9885)) ([533e818](https://github.com/corekraft/kore/commit/533e8189acc5395959952cce5328b17f92a6fb4a)), closes [#9464](https://github.com/corekraft/kore/issues/9464)
* **secrets:** the fixtures of the OpenBao bootstrap removal, with no caller yet ([#10022](https://github.com/corekraft/kore/issues/10022)) ([43ff174](https://github.com/corekraft/kore/commit/43ff1743148c736ed98073c58dd09ecdec1e51e8)), closes [#6006](https://github.com/corekraft/kore/issues/6006)
* **secrets:** the OpenBao listener gets TLS behind a flag that is off ([#9802](https://github.com/corekraft/kore/issues/9802)) ([ca85cd4](https://github.com/corekraft/kore/commit/ca85cd4b31d838fd1a96a6f4eade88ec92a09f34)), closes [#9460](https://github.com/corekraft/kore/issues/9460)
* **secrets:** the OpenBao restore login is rendered only while its value is on ([#9801](https://github.com/corekraft/kore/issues/9801)) ([3bc5bcc](https://github.com/corekraft/kore/commit/3bc5bccc89fafc935e0178c269cdd38bd81c4692)), closes [#9527](https://github.com/corekraft/kore/issues/9527)
* **secrets:** the OpenBao stack makes the sign-in test roles, policies and token self rights ([#9729](https://github.com/corekraft/kore/issues/9729)) ([b856989](https://github.com/corekraft/kore/commit/b856989c86407c19b8f1bd8c9e936fffde29e27b)), closes [#6006](https://github.com/corekraft/kore/issues/6006)
* **secrets:** the store signs the dump digest, behind database-backups ([#9715](https://github.com/corekraft/kore/issues/9715)) ([449fcc4](https://github.com/corekraft/kore/commit/449fcc43bb75f54c2d3cb7b5509810108982e499)), closes [#9672](https://github.com/corekraft/kore/issues/9672)
* **skills:** add product-intake, from a rough request to small tickets ([#10137](https://github.com/corekraft/kore/issues/10137)) ([6fe2d64](https://github.com/corekraft/kore/commit/6fe2d640357cc97509d5e3255742d2e6450662e3))
* **undercurrent:** accept lane capabilities in the BFF ingest ([#9969](https://github.com/corekraft/kore/issues/9969)) ([b718024](https://github.com/corekraft/kore/commit/b718024cdb2ac16d5e0d91f042058b300288bf33)), closes [#7424](https://github.com/corekraft/kore/issues/7424)
* **undercurrent:** accept lane capabilities in the schema checks ([#10005](https://github.com/corekraft/kore/issues/10005)) ([ce0599b](https://github.com/corekraft/kore/commit/ce0599bcc1892e6b8806b1880e489a35d8a9cd84)), closes [#7265](https://github.com/corekraft/kore/issues/7265)
* **undercurrent:** accept the Wayfinder lane graph from Lanes behind a flag that is off (part 3a of 3) ([#10323](https://github.com/corekraft/kore/issues/10323)) ([e873eda](https://github.com/corekraft/kore/commit/e873eda79fe0f6ee349262e3018cd2bc5daffa42))
* **undercurrent:** add the schema of the Wayfinder lane graph ([#10145](https://github.com/corekraft/kore/issues/10145)) ([7e407eb](https://github.com/corekraft/kore/commit/7e407eb180b8a8dc779e424ba33494d10ec5fae8))
* **undercurrent:** build snapshot products from PRODUCT.md texts ([#9975](https://github.com/corekraft/kore/issues/9975)) ([9c825c3](https://github.com/corekraft/kore/commit/9c825c357d17456ac10f3d2ae76b9f9fe22eb791)), closes [#7397](https://github.com/corekraft/kore/issues/7397)
* **undercurrent:** check the Wayfinder lane graph layout before it is stored ([#10309](https://github.com/corekraft/kore/issues/10309)) ([ebcfa45](https://github.com/corekraft/kore/commit/ebcfa455bc9f67d987ace8216189f16a41f56741))
* **undercurrent:** show each service state as up, not up, switched off or not known ([#9948](https://github.com/corekraft/kore/issues/9948)) ([f8e2d6e](https://github.com/corekraft/kore/commit/f8e2d6ea96865ca0d690048011e78c5af41f5b3b)), closes [#9287](https://github.com/corekraft/kore/issues/9287)
* **undercurrent:** show each service uptime on the product card ([#9953](https://github.com/corekraft/kore/issues/9953)) ([395978e](https://github.com/corekraft/kore/commit/395978e6cf4b9002b69e05159b329da236b02121)), closes [#7259](https://github.com/corekraft/kore/issues/7259)
* **undercurrent:** store the Wayfinder lane graph behind a flag that is off ([#10173](https://github.com/corekraft/kore/issues/10173)) ([d78d296](https://github.com/corekraft/kore/commit/d78d296efd8fd01590af169ededb4267de399a95))
* **undercurrent:** the outside check reads the health of the BFF and the frontend ([#9926](https://github.com/corekraft/kore/issues/9926)) ([2e6db09](https://github.com/corekraft/kore/commit/2e6db0959052776e97980942ed493f1d1699433a)), closes [#7995](https://github.com/corekraft/kore/issues/7995)
* **undercurrent:** the product card shows the lane line ([#9932](https://github.com/corekraft/kore/issues/9932)) ([7b84846](https://github.com/corekraft/kore/commit/7b8484669f35de3371c301830f88772c2ebae1a0)), closes [#7274](https://github.com/corekraft/kore/issues/7274)
* **undercurrent:** the snapshot schema carries the capabilities of each lane ([#9921](https://github.com/corekraft/kore/issues/9921)) ([ffac8cc](https://github.com/corekraft/kore/commit/ffac8cc3a82359f72f3610ac2581592bc29905fe)), closes [#7264](https://github.com/corekraft/kore/issues/7264)
* **vps:** give the agent account the owner's Neovim config ([#10039](https://github.com/corekraft/kore/issues/10039)) ([82a796d](https://github.com/corekraft/kore/commit/82a796d037ad4235eb458c701fa90d6a581ef659))
* **vps:** install the Docker Compose plugin in the agents role ([#10155](https://github.com/corekraft/kore/issues/10155)) ([137977a](https://github.com/corekraft/kore/commit/137977a75c52762bfce9dcf7c02592a5002123d2)), closes [#10154](https://github.com/corekraft/kore/issues/10154)
* **vps:** turn agent-runner-neovim-config on in prod ([#10040](https://github.com/corekraft/kore/issues/10040)) ([4cf0b9b](https://github.com/corekraft/kore/commit/4cf0b9b9ae5965c81f935eaae293407600217a59))


### Bug fixes

* **agent-runtime:** a command after a resume waits on the flag and limit of a start ([#9922](https://github.com/corekraft/kore/issues/9922)) ([9aedc6f](https://github.com/corekraft/kore/commit/9aedc6f29a60185b299550c3b0f53791cdfac89a)), closes [#9137](https://github.com/corekraft/kore/issues/9137)
* **agent-runtime:** an older service starts with a newer flag file ([#9929](https://github.com/corekraft/kore/issues/9929)) ([4befa13](https://github.com/corekraft/kore/commit/4befa133816f028bbe0137dffbbb42bf2393a61d)), closes [#9364](https://github.com/corekraft/kore/issues/9364)
* **agent-runtime:** the agent-writer image holds no Claude Code, and its workflow refuses an image that does ([#8511](https://github.com/corekraft/kore/issues/8511)) ([0127a46](https://github.com/corekraft/kore/commit/0127a463c3fdee73158b2d2f14aa55b5299932ca)), closes [#8482](https://github.com/corekraft/kore/issues/8482)
* **agent-runtime:** the Grants caller is the service and only a marked sandbox takes a grant ([#9991](https://github.com/corekraft/kore/issues/9991)) ([dfa89f3](https://github.com/corekraft/kore/commit/dfa89f338659cad2166976e65f4c10eac1128d5c)), closes [#9819](https://github.com/corekraft/kore/issues/9819)
* **agent-runtime:** the Grants egress selects gateway pods by the gateway label ([#9980](https://github.com/corekraft/kore/issues/9980)) ([485325b](https://github.com/corekraft/kore/commit/485325b2d3a3a96d855fd37f7f1a580e06d5fd3c)), closes [#9965](https://github.com/corekraft/kore/issues/9965)
* **backup:** a restore proves that a dump is ours before it uses it ([#9852](https://github.com/corekraft/kore/issues/9852)) ([0b94c1f](https://github.com/corekraft/kore/commit/0b94c1fa33e1491f2cfb6f8379c6b8fdda3e1ea3)), closes [#8933](https://github.com/corekraft/kore/issues/8933)
* **ci:** harden the undercurrent-pattern check ([#10009](https://github.com/corekraft/kore/issues/10009)) ([1f11fa1](https://github.com/corekraft/kore/commit/1f11fa11bb2abcb4c3f9c82794c321d7c5cff375)), closes [#9838](https://github.com/corekraft/kore/issues/9838)
* **ci:** judge undercurrent-pattern against the present main ([#9838](https://github.com/corekraft/kore/issues/9838)) ([2547990](https://github.com/corekraft/kore/commit/2547990a766cb7f50ba074da2ac053e395e6b1e0)), closes [#9655](https://github.com/corekraft/kore/issues/9655)
* **ci:** move the undercurrent images pin to the Identity-test correction ([#10025](https://github.com/corekraft/kore/issues/10025)) ([eb630a0](https://github.com/corekraft/kore/commit/eb630a04b70e25e5eb9a691efefc0cedadacebe8)), closes [#9700](https://github.com/corekraft/kore/issues/9700)
* **ci:** the flag-service check job has 25 minutes ([#10019](https://github.com/corekraft/kore/issues/10019)) ([db681c4](https://github.com/corekraft/kore/commit/db681c43c5e799c35227a19229866414c8fbb5b8)), closes [#10018](https://github.com/corekraft/kore/issues/10018)
* **ci:** the live workflow gives nightly.sh a read token for its locks ([#9994](https://github.com/corekraft/kore/issues/9994)) ([8dc320a](https://github.com/corekraft/kore/commit/8dc320a6de31171d77815680c8ebb5fcb90b3dca)), closes [#9942](https://github.com/corekraft/kore/issues/9942)
* **ci:** the pattern check judges each changed publishing app ([#9905](https://github.com/corekraft/kore/issues/9905)) ([37a98e5](https://github.com/corekraft/kore/commit/37a98e5a22f64d0997c4c04ddeda52db27041efa)), closes [#9894](https://github.com/corekraft/kore/issues/9894)
* **ci:** the pattern check reads each file name exactly ([#9979](https://github.com/corekraft/kore/issues/9979)) ([63f9ba9](https://github.com/corekraft/kore/commit/63f9ba90a5f918a18c5b33155a0a4bdc9825ca84)), closes [#9894](https://github.com/corekraft/kore/issues/9894)
* **data-protection:** prune keeps only sets that verify before it deletes ([#9983](https://github.com/corekraft/kore/issues/9983)) ([8c8a03d](https://github.com/corekraft/kore/commit/8c8a03d8c7381f0c4e8afb022b02effd87561f89)), closes [#9852](https://github.com/corekraft/kore/issues/9852)
* **deps:** pin glob, js-yaml and ws past the new scan advisories ([#9842](https://github.com/corekraft/kore/issues/9842)) ([246c0de](https://github.com/corekraft/kore/commit/246c0de4ebfc6d2ccb379d91cb6d44c895b8084c))
* **deps:** pin minimatch 11.0.31 in backstage and undercurrent frontend for GHSA-p9q2-3w37-w9wr ([#9783](https://github.com/corekraft/kore/issues/9783)) ([7daee1d](https://github.com/corekraft/kore/commit/7daee1d0a915f2bbf679859a9e2f046320099170)), closes [#9782](https://github.com/corekraft/kore/issues/9782)
* **golden-path:** accept the realm issuer URL as the projected token audience ([#9789](https://github.com/corekraft/kore/issues/9789)) ([51b10f7](https://github.com/corekraft/kore/commit/51b10f76bfec58b636905f691a54c827548bfc40)), closes [#9760](https://github.com/corekraft/kore/issues/9760)
* **harness:** read each written form of a group target ([#10010](https://github.com/corekraft/kore/issues/10010)) ([7af8a5e](https://github.com/corekraft/kore/commit/7af8a5e511b390b1a3a0e7a566691a480d6d8f1b)), closes [#9864](https://github.com/corekraft/kore/issues/9864)
* **harness:** read the order of full runs from the local history ([#10158](https://github.com/corekraft/kore/issues/10158)) ([253d800](https://github.com/corekraft/kore/commit/253d8006839d2abb91c2d78ca1505b510579bf34))
* **harness:** refuse explicit YAML tags and self-referring aliases in workflows ([#10012](https://github.com/corekraft/kore/issues/10012)) ([7ee8dee](https://github.com/corekraft/kore/commit/7ee8dee7f8a19a8575d2eb7b71a1bc4d6fab12d9)), closes [#9912](https://github.com/corekraft/kore/issues/9912)
* **harness:** refuse tag pushes on images.yml and parse workflow YAML ([#9912](https://github.com/corekraft/kore/issues/9912)) ([d739b88](https://github.com/corekraft/kore/commit/d739b88c9694ff245e1c8511e239c1837d5f3db8)), closes [#8467](https://github.com/corekraft/kore/issues/8467)
* **harness:** review post takes the head the reviewer read ([#9907](https://github.com/corekraft/kore/issues/9907)) ([a61f727](https://github.com/corekraft/kore/commit/a61f727359b7a9d2474826fcff4d64d7c5af8f8c)), closes [#9906](https://github.com/corekraft/kore/issues/9906)
* **harness:** rollout chart paths name the five new charts ([#10023](https://github.com/corekraft/kore/issues/10023)) ([1c30198](https://github.com/corekraft/kore/commit/1c30198ebd79577214bba011e2329df8a8ea943c)), closes [#10014](https://github.com/corekraft/kore/issues/10014)
* **harness:** the evidence status links to its run and names the head ([#9904](https://github.com/corekraft/kore/issues/9904)) ([d9ee41f](https://github.com/corekraft/kore/commit/d9ee41fd8f4afb212ea522773eb3bc13516abcfa)), closes [#9895](https://github.com/corekraft/kore/issues/9895)
* **harness:** the shared read cache polls and serves while a poll runs ([#10159](https://github.com/corekraft/kore/issues/10159)) ([7ebd87f](https://github.com/corekraft/kore/commit/7ebd87f05db5433a60dbd8de8cd42c7a631c2bb1)), closes [#4411](https://github.com/corekraft/kore/issues/4411)
* **host-node:** the gh-reader mint uses the absolute mise node path ([#9846](https://github.com/corekraft/kore/issues/9846)) ([d67de42](https://github.com/corekraft/kore/commit/d67de424e7e99b0d5142b117a0ba873c8ff56fbc))
* **images:** an image scan ignore entry names the image it is for ([#9848](https://github.com/corekraft/kore/issues/9848)) ([b90895d](https://github.com/corekraft/kore/commit/b90895d0feb59fcfe750b934be9916299edbc735)), closes [#9293](https://github.com/corekraft/kore/issues/9293)
* **images:** override tar to 8.2.3 in images/backstage for GHSA-4fq2-59rh-c7cw ([#9780](https://github.com/corekraft/kore/issues/9780)) ([fc29b6b](https://github.com/corekraft/kore/commit/fc29b6b497df87c1af9970777d54ddecbc7d170c)), closes [#9778](https://github.com/corekraft/kore/issues/9778)
* **kore:** a recorded correction supplies the missing Identity-test line for commit 430dcf5d4b ([#9893](https://github.com/corekraft/kore/issues/9893)) ([bb91b02](https://github.com/corekraft/kore/commit/bb91b02986f1e1b532c8539f3e4c0ecd833b8a54)), closes [#9892](https://github.com/corekraft/kore/issues/9892)
* **kore:** evaluate each exemption ADR once per load ([#9870](https://github.com/corekraft/kore/issues/9870)) ([3f0e2cf](https://github.com/corekraft/kore/commit/3f0e2cfe8b21c743359182e41d0795a272263b6e)), closes [#9579](https://github.com/corekraft/kore/issues/9579)
* **kore:** the flag-file check follows the flags of the pinned image ([#9945](https://github.com/corekraft/kore/issues/9945)) ([38c0e22](https://github.com/corekraft/kore/commit/38c0e2217a7313cdc9a4027b0090d1063fa19064)), closes [#9944](https://github.com/corekraft/kore/issues/9944)
* **lanes:** a hanging GitHub request times out with the existing 503 refusal ([#9791](https://github.com/corekraft/kore/issues/9791)) ([5946a7f](https://github.com/corekraft/kore/commit/5946a7f7a6db07d1ae41250f63d8d5f3112e6dec)), closes [#9790](https://github.com/corekraft/kore/issues/9790)
* **lanes:** a weight Idempotency-Key belongs to its caller ([#9815](https://github.com/corekraft/kore/issues/9815)) ([aee4812](https://github.com/corekraft/kore/commit/aee481247b2a73a6bac2ed233cda89b32b846c2c)), closes [#8627](https://github.com/corekraft/kore/issues/8627) [#9810](https://github.com/corekraft/kore/issues/9810)
* **lanes:** end the event subscription when an idle client disconnects ([#9816](https://github.com/corekraft/kore/issues/9816)) ([1371fd4](https://github.com/corekraft/kore/commit/1371fd459e9bb0f8813e5bfd0afe60b4cb8a1c6b)), closes [#7485](https://github.com/corekraft/kore/issues/7485) [#9809](https://github.com/corekraft/kore/issues/9809)
* **lanes:** GET /weights answers 503 with no-durable-store when the claim store is absent ([#9826](https://github.com/corekraft/kore/issues/9826)) ([cfa26c3](https://github.com/corekraft/kore/commit/cfa26c38ad3cf4e3b6fbe74f5e83b55330b945ae)), closes [#9747](https://github.com/corekraft/kore/issues/9747)
* **lanes:** make the next-claim turn decision and open one atomic step ([#9787](https://github.com/corekraft/kore/issues/9787)) ([85fe9bb](https://github.com/corekraft/kore/commit/85fe9bb5ca3529d7052aaa46f70b3ee70385e4ca)), closes [#9745](https://github.com/corekraft/kore/issues/9745)
* **lanes:** one function reads the product label for LeafProducts and the claim counter ([#9939](https://github.com/corekraft/kore/issues/9939)) ([6ac6136](https://github.com/corekraft/kore/commit/6ac6136dcaffb9972c2c0f4750f1148cbe5729d4)), closes [#9872](https://github.com/corekraft/kore/issues/9872)
* **lanes:** openLeaves refuses bad slugs and reads at most 50 pages ([#9813](https://github.com/corekraft/kore/issues/9813)) ([a908a42](https://github.com/corekraft/kore/commit/a908a429d9c3665d6aa35738c15533e4e1d2f97d)), closes [#9811](https://github.com/corekraft/kore/issues/9811) [#9812](https://github.com/corekraft/kore/issues/9812)
* **lanes:** PUT /weights refuses a product that is not a slug ([#9940](https://github.com/corekraft/kore/issues/9940)) ([e19c71a](https://github.com/corekraft/kore/commit/e19c71aef76b3d89188bd7c8989b2e4409b5559c)), closes [#9874](https://github.com/corekraft/kore/issues/9874)
* **platform:** grants is an application namespace that the gate and the binding share ([#10006](https://github.com/corekraft/kore/issues/10006)) ([9d08d0f](https://github.com/corekraft/kore/commit/9d08d0fb2ec5ab435b5c829c269808e1010546a0)), closes [#8395](https://github.com/corekraft/kore/issues/8395)
* **relay:** name a kept branch with no folder and the command that deletes it ([#10313](https://github.com/corekraft/kore/issues/10313)) ([6102f36](https://github.com/corekraft/kore/commit/6102f360188fe4b6c59f1e62ef7ef2d75c6d7aaa))
* **release:** end a hung inline scan and name a failed tool install ([#9981](https://github.com/corekraft/kore/issues/9981)) ([bd4691f](https://github.com/corekraft/kore/commit/bd4691f9ce61e8cb86aa145a938d71d6dec19c86)), closes [#9048](https://github.com/corekraft/kore/issues/9048)
* **release:** the release gate checks the pending release pull request commit ([#9989](https://github.com/corekraft/kore/issues/9989)) ([3895f3d](https://github.com/corekraft/kore/commit/3895f3deb4ca954cc53bcd9d39c37bbc92be7f32)), closes [#9786](https://github.com/corekraft/kore/issues/9786)
* **secrets:** chmod the OpenBao seal key before the chown to the server user ([#9733](https://github.com/corekraft/kore/issues/9733)) ([20b0eba](https://github.com/corekraft/kore/commit/20b0eba5e0686799de84320a9a0ea5240f2a04f7)), closes [#6621](https://github.com/corekraft/kore/issues/6621)
* **secrets:** the first-value gate second pass: the error name of a failed read, layer 3 as not built, and the snapshotJob contract test ([#9997](https://github.com/corekraft/kore/issues/9997)) ([601e788](https://github.com/corekraft/kore/commit/601e78863a3890955d66e1f694bf5ed1aa4ce8f7)), closes [#9464](https://github.com/corekraft/kore/issues/9464)
* **undercurrent:** check schema patterns with literal regular expressions ([#9919](https://github.com/corekraft/kore/issues/9919)) ([0f48909](https://github.com/corekraft/kore/commit/0f489096ab0af37a16121f2175bd319512172ad6)), closes [#7025](https://github.com/corekraft/kore/issues/7025)
* **undercurrent:** gate the lane ingest rules behind undercurrent.cockpit-lane-rules ([#9996](https://github.com/corekraft/kore/issues/9996)) ([0697b94](https://github.com/corekraft/kore/commit/0697b94caf715355988e959d8408e8fe9324c28a)), closes [#7424](https://github.com/corekraft/kore/issues/7424)
* **undercurrent:** ignore a stale off feature when deciding switched off ([#9960](https://github.com/corekraft/kore/issues/9960)) ([7e3b922](https://github.com/corekraft/kore/commit/7e3b922104988e330193e5f1c91e681b25eb5f70)), closes [#9955](https://github.com/corekraft/kore/issues/9955)
* **undercurrent:** one refused lane subject costs only itself, and the newest subjects come first ([#9700](https://github.com/corekraft/kore/issues/9700)) ([430dcf5](https://github.com/corekraft/kore/commit/430dcf5d4b65983c9b67af0dd21afce5b4b4ab84)), closes [#8708](https://github.com/corekraft/kore/issues/8708)
* **undercurrent:** probe the BFF when the frontend probe fails ([#9943](https://github.com/corekraft/kore/issues/9943)) ([199d551](https://github.com/corekraft/kore/commit/199d55180382f4387724b182e88d78197ba3afa7)), closes [#7995](https://github.com/corekraft/kore/issues/7995)
* **undercurrent:** read the flags again after a failed read that follows a good one, off ([#9949](https://github.com/corekraft/kore/issues/9949)) ([3de9fea](https://github.com/corekraft/kore/commit/3de9feaf89e1573226e70683b4d1234d6328ebf3)), closes [#9286](https://github.com/corekraft/kore/issues/9286)
* **undercurrent:** show stale and missing product service readings honestly ([#10000](https://github.com/corekraft/kore/issues/10000)) ([d23d5be](https://github.com/corekraft/kore/commit/d23d5be7ff735f35406bcf8322dfd0f8a2d91e51)), closes [#7259](https://github.com/corekraft/kore/issues/7259)


### Performance

* **release:** package, sign and verify the charts in parallel ([#9920](https://github.com/corekraft/kore/issues/9920)) ([4139b4b](https://github.com/corekraft/kore/commit/4139b4bff2898bc5c6e98a2f7a84dcefe4162fba)), closes [#5532](https://github.com/corekraft/kore/issues/5532)


### Refactoring

* **ci:** put the fast checks in the changes job ([#10331](https://github.com/corekraft/kore/issues/10331)) ([3d5ebaa](https://github.com/corekraft/kore/commit/3d5ebaa88b8d5ff4e14cd5b658948b6ee193e6ae))
* **cockpit:** leave one writer of the uptime field ([#9847](https://github.com/corekraft/kore/issues/9847)) ([cace40a](https://github.com/corekraft/kore/commit/cace40af16b40390a4f102a76e82d12113f7197d)), closes [#6055](https://github.com/corekraft/kore/issues/6055)
* **harness:** move the shell reader of the process-kill guard to its own module ([#9878](https://github.com/corekraft/kore/issues/9878)) ([f0bbb90](https://github.com/corekraft/kore/commit/f0bbb908c765e81067150423bafe6081362f54c4)), closes [#9864](https://github.com/corekraft/kore/issues/9864)
* **lanes-proof:** make up use the modules that settings, other runs, token, down and command hold ([#10354](https://github.com/corekraft/kore/issues/10354)) ([f1ae19b](https://github.com/corekraft/kore/commit/f1ae19bbb7bc995e3d07b75822b5be1d66bb68ae))


### Documentation

* **factory:** plan five-minute merges as the first goal of Agent Factory ([#10180](https://github.com/corekraft/kore/issues/10180)) ([250dfe6](https://github.com/corekraft/kore/commit/250dfe6a9c66f8cbc78e7c7f54c0dd1476486a7b))
* **factory:** record the group run and the release rule for main ([#10283](https://github.com/corekraft/kore/issues/10283)) ([63f634e](https://github.com/corekraft/kore/commit/63f634e007e7801c317902dd553034b1722c2719))
* **factory:** record the rules for a merge ([#10288](https://github.com/corekraft/kore/issues/10288)) ([187daee](https://github.com/corekraft/kore/commit/187daee976588f92edae927bf7267ba3091c5154))
* **factory:** turn the section 'Not yet a capability' into entries for catalog-engine ([#9797](https://github.com/corekraft/kore/issues/9797)) ([0be492a](https://github.com/corekraft/kore/commit/0be492aa49ba243bfcdafa8c213f09aca348c2ee)), closes [#7227](https://github.com/corekraft/kore/issues/7227)
* **factory:** turn the section 'Not yet a capability' into entries for local-environment ([#9796](https://github.com/corekraft/kore/issues/9796)) ([688b0c8](https://github.com/corekraft/kore/commit/688b0c85d150d435512fb68a6ca3d0e105553afd)), closes [#7235](https://github.com/corekraft/kore/issues/7235)
* **images:** state the rule of the local image lock so it matches the entry reference ([#9794](https://github.com/corekraft/kore/issues/9794)) ([515923b](https://github.com/corekraft/kore/commit/515923bd95bf5112fb05dd516652cafb4aa63c82)), closes [#7992](https://github.com/corekraft/kore/issues/7992)
* **lanes:** the plan to build Wayfinder, its research note and its terms ([#10041](https://github.com/corekraft/kore/issues/10041)) ([e3e9c39](https://github.com/corekraft/kore/commit/e3e9c391ecde641a28cee8fadc9e303bd9e09dd9)), closes [#7447](https://github.com/corekraft/kore/issues/7447) [#10048](https://github.com/corekraft/kore/issues/10048) [#10059](https://github.com/corekraft/kore/issues/10059)
* **platform-releases:** record the version fence of kore platform up and the kept lease file ([#9795](https://github.com/corekraft/kore/issues/9795)) ([d47411b](https://github.com/corekraft/kore/commit/d47411b904037c31c70d1b8ec2ec0d61a0ecd973)), closes [#5831](https://github.com/corekraft/kore/issues/5831)
* **platform:** record the Docker Compose proof run as an exception to the workstation build rule ([#10156](https://github.com/corekraft/kore/issues/10156)) ([c4789a2](https://github.com/corekraft/kore/commit/c4789a2607af58077bb1d7dede39c77de2bdb13b))
* **policy:** a constraint promotion reaches the cluster by the released chart lock ([#9937](https://github.com/corekraft/kore/issues/9937)) ([28ce899](https://github.com/corekraft/kore/commit/28ce89971593804ef9ac535e51af6c25ad2b1f6e)), closes [#9413](https://github.com/corekraft/kore/issues/9413)
* **secrets:** accept the root key decision and record the seal ([#9724](https://github.com/corekraft/kore/issues/9724)) ([071f5fb](https://github.com/corekraft/kore/commit/071f5fb80013d084c46d9251b1d4b751a4757ee8)), closes [#5703](https://github.com/corekraft/kore/issues/5703)
* **secrets:** name the pod-memory copy of the root key and the host swap check limit ([#10013](https://github.com/corekraft/kore/issues/10013)) ([3d76164](https://github.com/corekraft/kore/commit/3d761646d89f0fa7a8d12f42adbb5ccc773fb2eb)), closes [#6621](https://github.com/corekraft/kore/issues/6621)
* **secrets:** the worker credential contract lists the made-up- refusal ([#9720](https://github.com/corekraft/kore/issues/9720)) ([d0e095d](https://github.com/corekraft/kore/commit/d0e095d7b57b349ea9ed9fa735dd194f8bfcf021)), closes [#8388](https://github.com/corekraft/kore/issues/8388)

## [0.90.1](https://github.com/corekraft/kore/compare/v0.90.0...v0.90.1) (2026-12-29)


### Bug fixes

* **images:** kore-backup and canary-prober images leave out spec files ([#9776](https://github.com/corekraft/kore/issues/9776)) ([18deb87](https://github.com/corekraft/kore/commit/18deb873fa08125bcd2e1c28be7dd346e3734df6)), closes [#9775](https://github.com/corekraft/kore/issues/9775)

## [0.90.0](https://github.com/corekraft/kore/compare/v0.89.0...v0.90.0) (2026-12-29)


### Features

* **agent-runtime:** a person closes a ticket that did not run, failed, was refused or waits, behind a flag, off ([#9554](https://github.com/corekraft/kore/issues/9554)) ([11f0158](https://github.com/corekraft/kore/commit/11f0158ff2e515f33d6286a40539f96b4806ca51)), closes [#9511](https://github.com/corekraft/kore/issues/9511) [#9371](https://github.com/corekraft/kore/issues/9371)
* **agent-runtime:** add the transcript filter component, not called yet ([#9660](https://github.com/corekraft/kore/issues/9660)) ([5d99c56](https://github.com/corekraft/kore/commit/5d99c56b4b56d6baf636c2eead89804f7e164b35)), closes [#9228](https://github.com/corekraft/kore/issues/9228)
* **agent-runtime:** an unmarked agent sandbox may start with a ticket, a brief and a state, behind a flag that is off ([#9644](https://github.com/corekraft/kore/issues/9644)) ([8cd24c4](https://github.com/corekraft/kore/commit/8cd24c403db275dedfef47c0bc9c56a4c6eefa6a)), closes [#9378](https://github.com/corekraft/kore/issues/9378)
* **agent-runtime:** declare the transcript volume flag, off ([#9667](https://github.com/corekraft/kore/issues/9667)) ([ba115a3](https://github.com/corekraft/kore/commit/ba115a30b9e21b3d150cf2cf4fe6beb9d51e0c71)), closes [#9228](https://github.com/corekraft/kore/issues/9228)
* **agent-runtime:** kore-nonprod publishes the agent-runtime image ([#9607](https://github.com/corekraft/kore/issues/9607)) ([a3b17d2](https://github.com/corekraft/kore/commit/a3b17d2519a3141303e979967b1ee887544eedf6)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod publishes the agent-runtime image ([#9761](https://github.com/corekraft/kore/issues/9761)) ([591d2fb](https://github.com/corekraft/kore/commit/591d2fbcd331562705faec1ada158f7be5ffcf72)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod stops publishing the agent-runtime image ([#9608](https://github.com/corekraft/kore/issues/9608)) ([ef73332](https://github.com/corekraft/kore/commit/ef733325d158d0fd033000634d0abe1b7d9313f3)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod stops publishing the agent-runtime image ([#9762](https://github.com/corekraft/kore/issues/9762)) ([70b9def](https://github.com/corekraft/kore/commit/70b9def6f83b0457bc65c19651c521d18f4868b1)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** platform up starts Agent Substrate on kore-local, behind a flag that is off ([#9636](https://github.com/corekraft/kore/issues/9636)) ([85d0094](https://github.com/corekraft/kore/commit/85d009420cab2945a734882cde28b0c9ea8c0bb5)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** read a consent from its file, and run a hook before the relay starts a ticket ([#9671](https://github.com/corekraft/kore/issues/9671)) ([e768b9e](https://github.com/corekraft/kore/commit/e768b9eea0382bb5e4925a1982c2082370bd91a0)), closes [#9493](https://github.com/corekraft/kore/issues/9493)
* **agent-runtime:** the egress gateway can name the credential provider, off ([#9564](https://github.com/corekraft/kore/issues/9564)) ([d21906d](https://github.com/corekraft/kore/commit/d21906d6fb2db960f6f0e456bd18222f57be843e)), closes [#9531](https://github.com/corekraft/kore/issues/9531) [#9371](https://github.com/corekraft/kore/issues/9371)
* **agent-runtime:** the runner holds the client secret under one recorded exception and hands out only short access tokens, off by default ([#8514](https://github.com/corekraft/kore/issues/8514)) ([cad500c](https://github.com/corekraft/kore/commit/cad500cf3ee1cae61f5e48ebae24cdc8e0eef210)), closes [#8462](https://github.com/corekraft/kore/issues/8462)
* **backup:** a daily encrypted OpenBao snapshot, behind openbao-snapshots ([#9690](https://github.com/corekraft/kore/issues/9690)) ([bd71cab](https://github.com/corekraft/kore/commit/bd71cab307e5eef3ce886907edbc521f7f730571)), closes [#1659](https://github.com/corekraft/kore/issues/1659)
* **backup:** prune and the weekly drill read their environment's own copies and bucket ([#8992](https://github.com/corekraft/kore/issues/8992)) ([da994c2](https://github.com/corekraft/kore/commit/da994c22d8932dcd4c6f570303ead30955c5c0ee)), closes [#8927](https://github.com/corekraft/kore/issues/8927)
* **backup:** the watcher serves freshness numbers and alarms on stale or absent backups ([#9650](https://github.com/corekraft/kore/issues/9650)) ([2823873](https://github.com/corekraft/kore/commit/2823873043e853e008cee0fa74a94b4515f2400c)), closes [#8983](https://github.com/corekraft/kore/issues/8983)
* **ci:** the caller lanes-images.yml builds the Lanes image behind the lanes-images flag ([#9430](https://github.com/corekraft/kore/issues/9430)) ([2f57f1a](https://github.com/corekraft/kore/commit/2f57f1a503438e5440b5b32ff0cea862ec312975)), closes [#8503](https://github.com/corekraft/kore/issues/8503)
* **cluster:** kore-local refuses a running cluster that publishes a port off loopback ([#9621](https://github.com/corekraft/kore/issues/9621)) ([01b612d](https://github.com/corekraft/kore/commit/01b612d1f1b1a6e601a02f2e349fcd064c4f3fa2)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **cockpit:** a card for each platform service, as declared at a given commit ([#9574](https://github.com/corekraft/kore/issues/9574)) ([80a9bdb](https://github.com/corekraft/kore/commit/80a9bdb796c67fe8236d8d6c76eb48e773a6158a)), closes [#9287](https://github.com/corekraft/kore/issues/9287)
* **config:** the approved list names the next digests of the agent-runtime images ([#9629](https://github.com/corekraft/kore/issues/9629)) ([9c31970](https://github.com/corekraft/kore/commit/9c31970b21ad89413656735d65a3a5d95049fbb2)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **config:** the approved list names the next digests of the agent-runtime images of 12-29 ([#9765](https://github.com/corekraft/kore/issues/9765)) ([0f6f638](https://github.com/corekraft/kore/commit/0f6f638d4e4422cea3d90ef94fcdc2cc8768f897)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **credential-provider:** the credential provider gets its image and gives out only made-up values, behind a flag that is off ([#9723](https://github.com/corekraft/kore/issues/9723)) ([483d4a1](https://github.com/corekraft/kore/commit/483d4a1fd0e7ac9b67508199b0d72bb35228a0c5)), closes [#9533](https://github.com/corekraft/kore/issues/9533)
* **golden-path:** a service can set the value registration for its registration route ([#9648](https://github.com/corekraft/kore/issues/9648)) ([48eae51](https://github.com/corekraft/kore/commit/48eae51064e22b0b06cfa8d4a38c6f3c61061c74)), closes [#6791](https://github.com/corekraft/kore/issues/6791)
* **grants:** approval policies stay in the database through a restart ([#9737](https://github.com/corekraft/kore/issues/9737)) ([2489fb1](https://github.com/corekraft/kore/commit/2489fb11b2befaafbda41ce673815ef32ab60e5c)), closes [#9516](https://github.com/corekraft/kore/issues/9516)
* **grants:** create, decision, revoke and approval-policy routes act for the token's caller, behind a flag that is off ([#9728](https://github.com/corekraft/kore/issues/9728)) ([54af6f2](https://github.com/corekraft/kore/commit/54af6f22551a39840171337f671aef1d4d659c04)), closes [#9232](https://github.com/corekraft/kore/issues/9232)
* **grants:** the caller of each route is read from its bearer token, behind a flag that is off ([#9712](https://github.com/corekraft/kore/issues/9712)) ([cb0d40c](https://github.com/corekraft/kore/commit/cb0d40c733f79def2eacfec68c3aafefbd6051cb)), closes [#9232](https://github.com/corekraft/kore/issues/9232)
* **harness:** judge commands and queue merge check the session role, report while off ([#9017](https://github.com/corekraft/kore/issues/9017)) ([aafa8ce](https://github.com/corekraft/kore/commit/aafa8cebaa3ef750d24e971cd134ee8cced9f387)), closes [#9020](https://github.com/corekraft/kore/issues/9020)
* **harness:** local measures feature and environment flags too, and a failed kore local up names them ([#9576](https://github.com/corekraft/kore/issues/9576)) ([1973d61](https://github.com/corekraft/kore/commit/1973d61e491023ffcf781a70305e7dfe05b84642)), closes [#3032](https://github.com/corekraft/kore/issues/3032)
* **harness:** pr from-result opens a checked result as one pull request ([#9599](https://github.com/corekraft/kore/issues/9599)) ([f53da03](https://github.com/corekraft/kore/commit/f53da03104b451695e6235e694052fa449b79974)), closes [#9465](https://github.com/corekraft/kore/issues/9465)
* **harness:** pr open runs the quick checks first, behind a flag that is off ([#9654](https://github.com/corekraft/kore/issues/9654)) ([77a7b52](https://github.com/corekraft/kore/commit/77a7b52aef5c2f60e08ec9b95c96f75026327c3e)), closes [#9558](https://github.com/corekraft/kore/issues/9558)
* **harness:** pr open's quick checks refuse only a real branch conflict with origin/main, and fetch the base first ([#9696](https://github.com/corekraft/kore/issues/9696)) ([d275cc2](https://github.com/corekraft/kore/commit/d275cc270b84fdb50c533393378b7dca0f136816)), closes [#9558](https://github.com/corekraft/kore/issues/9558)
* **harness:** pr open's quick checks run the related tests of changed specs and read a named --head's checkout ([#9691](https://github.com/corekraft/kore/issues/9691)) ([32c9460](https://github.com/corekraft/kore/commit/32c946073608eb63984db14b8eeff53674c3221d)), closes [#9558](https://github.com/corekraft/kore/issues/9558)
* **harness:** the posted review carries a review-run line, and a re-review reads the whole difference when its earlier line fails ([#8973](https://github.com/corekraft/kore/issues/8973)) ([9c2b458](https://github.com/corekraft/kore/commit/9c2b45884608c01b82110cb1817e968d4c54119c)), closes [#8923](https://github.com/corekraft/kore/issues/8923)
* **identity:** an agent client reads its secret from the keycloak-secrets store of the Secrets API ([#9612](https://github.com/corekraft/kore/issues/9612)) ([c8a80bd](https://github.com/corekraft/kore/commit/c8a80bd999803671a7f11183848d9ba9bdf36095)), closes [#8460](https://github.com/corekraft/kore/issues/8460)
* **identity:** the platform realm gives the Lanes service a client for agent-runtime, off ([#9703](https://github.com/corekraft/kore/issues/9703)) ([88cad69](https://github.com/corekraft/kore/commit/88cad6940d8ae560b6691c7d9739eb994123936d)), closes [#9393](https://github.com/corekraft/kore/issues/9393)
* **identity:** the realm declares the Lanes scopes behind a flag that is off ([#9635](https://github.com/corekraft/kore/issues/9635)) ([f561748](https://github.com/corekraft/kore/commit/f56174836b8147351a0ecb408fb7235b7d1c0d36)), closes [#7730](https://github.com/corekraft/kore/issues/7730)
* **identity:** two test clients on kore-local give a Lanes session and its envoy a token ([#9739](https://github.com/corekraft/kore/issues/9739)) ([bb55d6a](https://github.com/corekraft/kore/commit/bb55d6ad78dd94e25234d4c7e42821eb9c191d8b)), closes [#9738](https://github.com/corekraft/kore/issues/9738)
* **images:** add the grants entry to the local image lock ([#9682](https://github.com/corekraft/kore/issues/9682)) ([cf73a32](https://github.com/corekraft/kore/commit/cf73a32835021f7aad81c570a08cf3427e6df435)), closes [#7974](https://github.com/corekraft/kore/issues/7974)
* **images:** kore-local admits signed agent-runtime images beside the local key, behind a flag that is off ([#9609](https://github.com/corekraft/kore/issues/9609)) ([9b147c6](https://github.com/corekraft/kore/commit/9b147c69881846fba9c3b6895442658f864c2e09)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **images:** the golden-path chart gives the Lanes image to its workload ([#9518](https://github.com/corekraft/kore/issues/9518)) ([cf223a3](https://github.com/corekraft/kore/commit/cf223a3897f97c0b74dfa61e1ab055af4e4dbb7f)), closes [#9397](https://github.com/corekraft/kore/issues/9397)
* **images:** the image lock on kore-local accepts the platform app image signer ([#9541](https://github.com/corekraft/kore/issues/9541)) ([2c928cd](https://github.com/corekraft/kore/commit/2c928cd34060888aa9a783937ee99eedb86805a8)), closes [#9443](https://github.com/corekraft/kore/issues/9443) [#9443](https://github.com/corekraft/kore/issues/9443)
* **kore:** deny application admission behind application-admission-deny ([#9664](https://github.com/corekraft/kore/issues/9664)) ([64806ff](https://github.com/corekraft/kore/commit/64806ffbb0790fe0f3d349902c0109fe208553b0)), closes [#6355](https://github.com/corekraft/kore/issues/6355)
* **kore:** local up skips an app whose platform flag is off and deploys flagged apps last ([#9580](https://github.com/corekraft/kore/issues/9580)) ([a8592ed](https://github.com/corekraft/kore/commit/a8592ed73ae01765e20583e2fe7746a3bf3edca8)), closes [#7974](https://github.com/corekraft/kore/issues/7974)
* **kore:** the delivery gate of Lanes holds back its Service record while lanes-delivery is off ([#8521](https://github.com/corekraft/kore/issues/8521)) ([47f77bc](https://github.com/corekraft/kore/commit/47f77bcaed2fef1b7184fac9be965a0f25827021)), closes [#8502](https://github.com/corekraft/kore/issues/8502)
* **kore:** the delivery holds the flag service back while its flag is off ([#9686](https://github.com/corekraft/kore/issues/9686)) ([d261141](https://github.com/corekraft/kore/commit/d261141b7087326ae18a874b1683cf499f262345)), closes [#6067](https://github.com/corekraft/kore/issues/6067)
* **kore:** the local start skips a secrets file this machine cannot read ([#9677](https://github.com/corekraft/kore/issues/9677)) ([d929fee](https://github.com/corekraft/kore/commit/d929fee155412b00cc11a0dcfed7d1b8f42e8472)), closes [#9132](https://github.com/corekraft/kore/issues/9132) [#9676](https://github.com/corekraft/kore/issues/9676)
* **kore:** the sign-in test user chart reaches local, behind a flag that stays off ([#9320](https://github.com/corekraft/kore/issues/9320)) ([2d73751](https://github.com/corekraft/kore/commit/2d737516ac728b0727511d36f114524b4691d2ed)), closes [#9229](https://github.com/corekraft/kore/issues/9229)
* **kore:** the sign-in test user check, behind the flag signin-test-user-proof ([#9674](https://github.com/corekraft/kore/issues/9674)) ([daec10c](https://github.com/corekraft/kore/commit/daec10c1c3d5e17758a5558a404434de81a70a82)), closes [#9229](https://github.com/corekraft/kore/issues/9229) [#9229](https://github.com/corekraft/kore/issues/9229)
* **lanes:** a caller reads and writes only the lane of its own product ([#9742](https://github.com/corekraft/kore/issues/9742)) ([e7d0a66](https://github.com/corekraft/kore/commit/e7d0a66cd3eae4874055867a53077dad632e2cb0)), closes [#9387](https://github.com/corekraft/kore/issues/9387)
* **lanes:** a new issue enters the queue with no session, and the queue names each missing label ([#9740](https://github.com/corekraft/kore/issues/9740)) ([84d99df](https://github.com/corekraft/kore/commit/84d99df2c486dc1b08966088847ba0b5af91072e)), closes [#9538](https://github.com/corekraft/kore/issues/9538)
* **lanes:** add POST /claims to make a claim on a leaf, and repeat the call safely ([#9582](https://github.com/corekraft/kore/issues/9582)) ([3a58668](https://github.com/corekraft/kore/commit/3a58668793bc98e1478f3c2b1ebfc5b02a7bae8b)), closes [#7467](https://github.com/corekraft/kore/issues/7467)
* **lanes:** draw the line with five stations and one dot for each request ([#9065](https://github.com/corekraft/kore/issues/9065)) ([ad2a18f](https://github.com/corekraft/kore/commit/ad2a18fc96046b0a8b4e9c965a71a0367f0532e1)), closes [#7525](https://github.com/corekraft/kore/issues/7525)
* **lanes:** give a claim back through the API ([#9653](https://github.com/corekraft/kore/issues/9653)) ([97a1f04](https://github.com/corekraft/kore/commit/97a1f04bd868eaf7aadde15058e8654ac329aa23)), closes [#7468](https://github.com/corekraft/kore/issues/7468)
* **lanes:** Lanes accepts a verified platform token and returns its scopes and caller ([#9679](https://github.com/corekraft/kore/issues/9679)) ([77804cc](https://github.com/corekraft/kore/commit/77804cc1cdeab0779ffa2f763e17bb323792f2e5)), closes [#9372](https://github.com/corekraft/kore/issues/9372)
* **lanes:** lanes asks agent-runtime for one agent sandbox for a claim ([#9743](https://github.com/corekraft/kore/issues/9743)) ([d3b11ab](https://github.com/corekraft/kore/commit/d3b11ab4039104940c2372921aadc9f9679e147b)), closes [#9379](https://github.com/corekraft/kore/issues/9379)
* **lanes:** Lanes counts the tickets of a consent and refuses past the number, the end time or a stop ([#9539](https://github.com/corekraft/kore/issues/9539)) ([601f2d9](https://github.com/corekraft/kore/commit/601f2d953590da0e83a5f9deb585f1fcd93779ec)), closes [#9515](https://github.com/corekraft/kore/issues/9515)
* **lanes:** Lanes keeps the brief and the state of each lane in its database ([#9713](https://github.com/corekraft/kore/issues/9713)) ([3657353](https://github.com/corekraft/kore/commit/36573533375d32f854a0f484730503233773a1c5)), closes [#9376](https://github.com/corekraft/kore/issues/9376) [#9377](https://github.com/corekraft/kore/issues/9377)
* **lanes:** read one claim and list claims through the API ([#9689](https://github.com/corekraft/kore/issues/9689)) ([78f1843](https://github.com/corekraft/kore/commit/78f1843a6c1ee2fdf76ded2d494f54c63e790ae6)), closes [#7469](https://github.com/corekraft/kore/issues/7469)
* **lanes:** store each completed claim request, so a late repeat gets the stored result ([#9705](https://github.com/corekraft/kore/issues/9705)) ([157034a](https://github.com/corekraft/kore/commit/157034af131a55da90bc8c76192d80da7c96d8b8)), closes [#8601](https://github.com/corekraft/kore/issues/8601)
* **lanes:** the envoy of a product orders its queue ([#9707](https://github.com/corekraft/kore/issues/9707)) ([524c378](https://github.com/corekraft/kore/commit/524c37840eeab7251064b53916fc3219b159fd71)), closes [#7482](https://github.com/corekraft/kore/issues/7482)
* **lanes:** the event store and the slot event stream ([#8618](https://github.com/corekraft/kore/issues/8618)) ([8aa971d](https://github.com/corekraft/kore/commit/8aa971d5e2b7dfb14407d5dfcf32c8f65a2de0bf)), closes [#7485](https://github.com/corekraft/kore/issues/7485)
* **lanes:** the GitHub port lists the open leaves of a product ([#9543](https://github.com/corekraft/kore/issues/9543)) ([e186098](https://github.com/corekraft/kore/commit/e186098ff81ca299aa3f88cf37e53b491b767cec)), closes [#9374](https://github.com/corekraft/kore/issues/9374)
* **lanes:** the slot gives its next ticket and refuses a leaf that is not eligible ([#9714](https://github.com/corekraft/kore/issues/9714)) ([8052db6](https://github.com/corekraft/kore/commit/8052db6969cfce2795b0ee727fb29e1e5f0f88df)), closes [#7484](https://github.com/corekraft/kore/issues/7484) [#7553](https://github.com/corekraft/kore/issues/7553)
* **lanes:** wire the database of Lanes and its migrate command ([#9656](https://github.com/corekraft/kore/issues/9656)) ([58c1ebc](https://github.com/corekraft/kore/commit/58c1ebc41edbf099f24968ae76e441571e6173b6)), closes [#8603](https://github.com/corekraft/kore/issues/8603)
* **platform-keycloak:** render the agent-nonprod-lane client behind a flag that is off ([#9658](https://github.com/corekraft/kore/issues/9658)) ([e052f22](https://github.com/corekraft/kore/commit/e052f22b572639a20ecfb90052176aab9bdb09d5)), closes [#9351](https://github.com/corekraft/kore/issues/9351)
* **platform-keycloak:** two test clients for the secrets API audience, behind a flag that is off ([#9683](https://github.com/corekraft/kore/issues/9683)) ([a6f795f](https://github.com/corekraft/kore/commit/a6f795fd9a84d268cd6cbf2fd33ab35387541876)), closes [#9312](https://github.com/corekraft/kore/issues/9312)
* **platform:** kore local up fetches the two start locks itself in kore-local ([#9666](https://github.com/corekraft/kore/issues/9666)) ([f61e725](https://github.com/corekraft/kore/commit/f61e725dfaa0c05cb04908d0bdd6554396695c0c)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **platform:** the records folder of local and nonprod is a stage before infra/services ([#9611](https://github.com/corekraft/kore/issues/9611)) ([a0cea4c](https://github.com/corekraft/kore/commit/a0cea4c7197d0ed8a4dd073d7426dcebf59c21a1)), closes [#9371](https://github.com/corekraft/kore/issues/9371)
* **release:** the checks of a release pull request start by themselves ([#9626](https://github.com/corekraft/kore/issues/9626)) ([8f86929](https://github.com/corekraft/kore/commit/8f86929ba78e9278c442609b0e550e108c7b1aed)), closes [#6057](https://github.com/corekraft/kore/issues/6057)
* **secrets:** a secret reference kind keeps names in its service namespace, off ([#9156](https://github.com/corekraft/kore/issues/9156)) ([d7a3c5d](https://github.com/corekraft/kore/commit/d7a3c5dff8a63293f33bb1e27845e48b3cba904d)), closes [#5228](https://github.com/corekraft/kore/issues/5228)
* **secrets:** the first-value gate takes a made-up value under a made-up name, behind a flag that is off ([#9693](https://github.com/corekraft/kore/issues/9693)) ([0698d53](https://github.com/corekraft/kore/commit/0698d53c3e20ca313456890427499ec42c108ef9)), closes [#6369](https://github.com/corekraft/kore/issues/6369)
* **secrets:** the live proof of the secrets API on kore-local ([#9606](https://github.com/corekraft/kore/issues/9606)) ([bc4a62b](https://github.com/corekraft/kore/commit/bc4a62b2c2e7b2ec077b510c2e46f500997d0b7b)), closes [#6369](https://github.com/corekraft/kore/issues/6369)
* **secrets:** the made-up chart values come from the environment record and refuse an unknown name ([#9697](https://github.com/corekraft/kore/issues/9697)) ([f8a186f](https://github.com/corekraft/kore/commit/f8a186fb34783854ff8f720ee9728f3f8aa1ee51)), closes [#6369](https://github.com/corekraft/kore/issues/6369)
* **secrets:** the secrets API server, behind the flag secrets-api ([#9605](https://github.com/corekraft/kore/issues/9605)) ([f765b5c](https://github.com/corekraft/kore/commit/f765b5cfb3a1368213c4a67e97db4a0e10f6c516)), closes [#6369](https://github.com/corekraft/kore/issues/6369)
* **tofu:** the OpenBao stacks take an expected cluster name, and the snapshot role is always made ([#9716](https://github.com/corekraft/kore/issues/9716)) ([aecd194](https://github.com/corekraft/kore/commit/aecd194d3847b604e9d63dacef2420dd363c2a00)), closes [#2569](https://github.com/corekraft/kore/issues/2569)
* **undercurrent:** the registration key set trusts the cluster CA and sends a token ([#9569](https://github.com/corekraft/kore/issues/9569)) ([f1b565e](https://github.com/corekraft/kore/commit/f1b565e715011a891c7b62fa346176923fb89607)), closes [#9287](https://github.com/corekraft/kore/issues/9287)
* **undercurrent:** the route that registers a subject and takes its reports, behind a flag that is off ([#9581](https://github.com/corekraft/kore/issues/9581)) ([030c7e5](https://github.com/corekraft/kore/commit/030c7e53334ace1f69e61a7ab7f71e5d945d5acb)), closes [#6791](https://github.com/corekraft/kore/issues/6791)
* **undercurrent:** the screen shows each agent sandbox with its lane, ticket and state ([#9638](https://github.com/corekraft/kore/issues/9638)) ([aa0b2b8](https://github.com/corekraft/kore/commit/aa0b2b82d2e1a158fa559ba58d64f43affb002ee)), closes [#9477](https://github.com/corekraft/kore/issues/9477)
* **undercurrent:** the server keeps and serves cards that have no plan block ([#9610](https://github.com/corekraft/kore/issues/9610)) ([3c914ad](https://github.com/corekraft/kore/commit/3c914adbd946747a6483647fdb6be5608b603c31)), closes [#9287](https://github.com/corekraft/kore/issues/9287)
* **undercurrent:** the snapshot and the screen show each lane subject that Lanes pushes ([#9620](https://github.com/corekraft/kore/issues/9620)) ([a870692](https://github.com/corekraft/kore/commit/a870692ceedad8373eda3c492abf8f906f4e1869)), closes [#8708](https://github.com/corekraft/kore/issues/8708)


### Bug fixes

* **agent-runtime:** a command after a resume waits until the sandbox takes a connection ([#9560](https://github.com/corekraft/kore/issues/9560)) ([91abc3e](https://github.com/corekraft/kore/commit/91abc3eb58ee6e797dafb75854bdb84597db6090)), closes [#9137](https://github.com/corekraft/kore/issues/9137) [#9371](https://github.com/corekraft/kore/issues/9371)
* **backstage:** pin node-forge to 1.5.0 to clear GHSA-4f24-j528-49r3 ([#9670](https://github.com/corekraft/kore/issues/9670)) ([54372dc](https://github.com/corekraft/kore/commit/54372dca621c39dd0c0b5a9453fc574023bdceb6)), closes [#9668](https://github.com/corekraft/kore/issues/9668)
* **backstage:** pin tar to 8.1.3 to clear GHSA-9pfw-68pj-348w ([#9768](https://github.com/corekraft/kore/issues/9768)) ([6ae85e5](https://github.com/corekraft/kore/commit/6ae85e5da47515a59db273502525bd2d53f40920)), closes [#9767](https://github.com/corekraft/kore/issues/9767)
* **backstage:** pin tar to 8.1.6 to clear the new advisories ([#9772](https://github.com/corekraft/kore/issues/9772)) ([b214607](https://github.com/corekraft/kore/commit/b214607566333329a16fa2a6cb6d54cf9a6548e4)), closes [#9767](https://github.com/corekraft/kore/issues/9767)
* **harness:** flag activate refuses a flag that the manifest marks as not applicable ([#9698](https://github.com/corekraft/kore/issues/9698)) ([d6ea4d0](https://github.com/corekraft/kore/commit/d6ea4d049e09fe8997a67a2a8b12616da201dfc3)), closes [#9603](https://github.com/corekraft/kore/issues/9603) [#9603](https://github.com/corekraft/kore/issues/9603)
* **harness:** pr evidence keeps every declaration line of a pull request body ([#9625](https://github.com/corekraft/kore/issues/9625)) ([a8d58c6](https://github.com/corekraft/kore/commit/a8d58c64cb16020ae8a107faf5f68373140637bb)), closes [#8744](https://github.com/corekraft/kore/issues/8744) [#8702](https://github.com/corekraft/kore/issues/8702)
* **harness:** the budget rerun must not inherit KORE_UNIT_SHARD ([#9708](https://github.com/corekraft/kore/issues/9708)) ([d664312](https://github.com/corekraft/kore/commit/d6643124e9dddf3509316cf48e58ae09c8a31ac5)), closes [#9699](https://github.com/corekraft/kore/issues/9699)
* **harness:** the review at open reads its flag from the review root ([#9639](https://github.com/corekraft/kore/issues/9639)) ([6d1657f](https://github.com/corekraft/kore/commit/6d1657f93633bba04eebe649da11f7b17035ccb8)), closes [#9465](https://github.com/corekraft/kore/issues/9465)
* **kore:** a recorded correction supplies the missing Identity-test line for commit cc4ecb99e7 ([#9741](https://github.com/corekraft/kore/issues/9741)) ([6a6a009](https://github.com/corekraft/kore/commit/6a6a00927b50ee43ad8fada78c1b1a8c9ded258c)), closes [#9736](https://github.com/corekraft/kore/issues/9736) [#9736](https://github.com/corekraft/kore/issues/9736)
* **kore:** give the release values to helm on stdin, not in one argument ([#9719](https://github.com/corekraft/kore/issues/9719)) ([7cd11ca](https://github.com/corekraft/kore/commit/7cd11ca0613ad68e322f1bf69e39f965a63be5b1)), closes [#9701](https://github.com/corekraft/kore/issues/9701)
* **kore:** keep the sign-in test namespace inside the admission webhook ([#9694](https://github.com/corekraft/kore/issues/9694)) ([a385b60](https://github.com/corekraft/kore/commit/a385b60890e5e0cc5e812bd1b6aa9daf1c513f11)), closes [#6355](https://github.com/corekraft/kore/issues/6355)
* **kore:** the publish range check counts a Python test file as a test file ([#9652](https://github.com/corekraft/kore/issues/9652)) ([a2d249f](https://github.com/corekraft/kore/commit/a2d249f4428f747a47133c9ddadda10db5e7ce46)), closes [#9321](https://github.com/corekraft/kore/issues/9321)
* **lanes:** Lanes with a database starts no JDBC session that has no table ([#9702](https://github.com/corekraft/kore/issues/9702)) ([06e00a7](https://github.com/corekraft/kore/commit/06e00a7e5123bc8279a81ad66eb97cbe48db1ba1)), closes [#9673](https://github.com/corekraft/kore/issues/9673)
* **lanes:** refuse a leaf whose product label changed before the grant ([#9753](https://github.com/corekraft/kore/issues/9753)) ([790d933](https://github.com/corekraft/kore/commit/790d933a4f4fc8ea34733f35937fa3dddba4879c)), closes [#9746](https://github.com/corekraft/kore/issues/9746)
* **lanes:** the tar build of the lanes image runs stageExtras ([#9397](https://github.com/corekraft/kore/issues/9397)) ([#9711](https://github.com/corekraft/kore/issues/9711)) ([5067346](https://github.com/corekraft/kore/commit/50673468eddd3470eb34b4584b9589c4b7c33bf7))
* **nightly:** the scratch overlay drops appSigners from its image policy ([#9631](https://github.com/corekraft/kore/issues/9631)) ([7871029](https://github.com/corekraft/kore/commit/7871029315ebd1e05fce58e963589afc3fb854b3)), closes [#9627](https://github.com/corekraft/kore/issues/9627)
* **platform:** kore-local gives the Substrate folders a volume that the cluster delete removes ([#9589](https://github.com/corekraft/kore/issues/9589)) ([609aa28](https://github.com/corekraft/kore/commit/609aa2811871f4821cbcd57889b20ad0a044c605)), closes [#9132](https://github.com/corekraft/kore/issues/9132)
* **reference:** a hung test fails by name after 60 seconds ([#9619](https://github.com/corekraft/kore/issues/9619)) ([b88219e](https://github.com/corekraft/kore/commit/b88219e70bbd9d1b0507ed9cbabf3e99b4bb466f)), closes [#9604](https://github.com/corekraft/kore/issues/9604)
* **substrate:** the start window proves the closed state before it opens ([#9669](https://github.com/corekraft/kore/issues/9669)) ([aa74c55](https://github.com/corekraft/kore/commit/aa74c550f5295af148f6b7c0d99bf00b542c2ea4)), closes [#8479](https://github.com/corekraft/kore/issues/8479)


### Refactoring

* **config:** one reader lists the Service records in infra/services ([#9577](https://github.com/corekraft/kore/issues/9577)) ([455c14e](https://github.com/corekraft/kore/commit/455c14e77e91d5cf3dd9910d5bba676005562962)), closes [#9371](https://github.com/corekraft/kore/issues/9371) [#9371](https://github.com/corekraft/kore/issues/9371)


### Documentation

* **agent-runtime:** a marked agent sandbox can have a worker identity with one grant ([#9544](https://github.com/corekraft/kore/issues/9544)) ([abdcb63](https://github.com/corekraft/kore/commit/abdcb639956bfbd6b34ac94183b5eaccbb2b6a49)), closes [#9530](https://github.com/corekraft/kore/issues/9530)
* **identity:** the lane client record replaces the pull request of its first head ([#9646](https://github.com/corekraft/kore/issues/9646)) ([0ffd321](https://github.com/corekraft/kore/commit/0ffd32178f2deefeb640deb78ffe625cd16dbe81)), closes [#9351](https://github.com/corekraft/kore/issues/9351)
* **policy:** a rule in observe refuses nothing, and a new ADR refines the outage ADR ([#9637](https://github.com/corekraft/kore/issues/9637)) ([babb541](https://github.com/corekraft/kore/commit/babb54124a830464cff941a19ba39033e65160d6)), closes [#6622](https://github.com/corekraft/kore/issues/6622)
* **secrets:** record the exception for the pi gateway key ([#9685](https://github.com/corekraft/kore/issues/9685)) ([d573e68](https://github.com/corekraft/kore/commit/d573e68ac8ea232773e6968bc2583268347b13fb)), closes [#9684](https://github.com/corekraft/kore/issues/9684)

## [0.89.0](https://github.com/corekraft/kore/compare/v0.88.0...v0.89.0) (2026-12-28)


### Features

* **agent-runtime:** a fixed rule says which files of a ticket may leave a sandbox, not wired yet ([#9507](https://github.com/corekraft/kore/issues/9507)) ([9c0456e](https://github.com/corekraft/kore/commit/9c0456e2a3ad8f4b82c61e9e6c767842e6aa82ae)), closes [#9480](https://github.com/corekraft/kore/issues/9480)
* **agent-runtime:** a marked agent sandbox takes a further ticket after the take, off ([#9491](https://github.com/corekraft/kore/issues/9491)) ([336f565](https://github.com/corekraft/kore/commit/336f56594d128116fb3b34eb1b4985837eec9668)), closes [#9479](https://github.com/corekraft/kore/issues/9479)
* **agent-runtime:** Claude Code in the sandbox image starts in auto mode ([#9486](https://github.com/corekraft/kore/issues/9486)) ([fe068ce](https://github.com/corekraft/kore/commit/fe068ce35c0922bee839e592775b30bf2c50dea0)), closes [#9481](https://github.com/corekraft/kore/issues/9481)
* **agent-runtime:** kore-nonprod turns agent-runtime.ticket-work on ([#9389](https://github.com/corekraft/kore/issues/9389)) ([3d9eb18](https://github.com/corekraft/kore/commit/3d9eb18ac4404fc5910e79aed41c012585976894)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** the files that may leave a sandbox come from the ticket, behind a flag, off ([#9506](https://github.com/corekraft/kore/issues/9506)) ([efb7e94](https://github.com/corekraft/kore/commit/efb7e948ceaac4a2257143ea1bc5a0de35886ab3)), closes [#9480](https://github.com/corekraft/kore/issues/9480)
* **agent-runtime:** the key set read has a connect and a read limit ([#9545](https://github.com/corekraft/kore/issues/9545)) ([381a30d](https://github.com/corekraft/kore/commit/381a30df7c4a47e25fcfd42d39ebb7a8a76170f5)), closes [#9371](https://github.com/corekraft/kore/issues/9371)
* **credential-provider:** the stack apply reads the operator token from stdin and applies nothing ([#9403](https://github.com/corekraft/kore/issues/9403)) ([ccb3878](https://github.com/corekraft/kore/commit/ccb3878347074cfe1b21eb01eb1c5030e4e91716)), closes [#8388](https://github.com/corekraft/kore/issues/8388)
* **data-protection:** refuse an OpenBao snapshot before it is decrypted ([#9454](https://github.com/corekraft/kore/issues/9454)) ([e42ded7](https://github.com/corekraft/kore/commit/e42ded75591e2cbe4b099e475ceb7e0854855df9)), closes [#1660](https://github.com/corekraft/kore/issues/1660)
* **identity:** the worker identity routes of Grants authenticate the caller and act only in its suborg ([#9519](https://github.com/corekraft/kore/issues/9519)) ([30e25b4](https://github.com/corekraft/kore/commit/30e25b42317412478b5c8d4e490071c8fcbb06e3)), closes [#8504](https://github.com/corekraft/kore/issues/8504)
* **kore:** ticket-work prints the path of a refused result and names WORK_FILES ([#9505](https://github.com/corekraft/kore/issues/9505)) ([b34ec44](https://github.com/corekraft/kore/commit/b34ec44cbc926c8062ac65ce33e885f8758f4a78)), closes [#9480](https://github.com/corekraft/kore/issues/9480)
* **lanes:** one function that tells if a leaf is eligible, and why not ([#9513](https://github.com/corekraft/kore/issues/9513)) ([d3cb81c](https://github.com/corekraft/kore/commit/d3cb81c29b66a21a99c912ef95749e78b8817617)), closes [#7470](https://github.com/corekraft/kore/issues/7470)
* **lanes:** read the requests of the line from GitHub, with or with no credential ([#9428](https://github.com/corekraft/kore/issues/9428)) ([27c7186](https://github.com/corekraft/kore/commit/27c7186f929abfd635539bee25140e2c5d660709)), closes [#8449](https://github.com/corekraft/kore/issues/8449)
* **lanes:** the audit store, and one audit entry for each change of a weight ([#8623](https://github.com/corekraft/kore/issues/8623)) ([d7276e5](https://github.com/corekraft/kore/commit/d7276e5d3c96e0d4bd1e63ca877506a883601115)), closes [#7551](https://github.com/corekraft/kore/issues/7551)
* **lanes:** the authorizer returns the identity, and the audit entry records it as the caller ([#9542](https://github.com/corekraft/kore/issues/9542)) ([c84816a](https://github.com/corekraft/kore/commit/c84816a5e65b7b487154985975bda1e4060cb466)), closes [#8627](https://github.com/corekraft/kore/issues/8627)
* **lanes:** the claim store, with one open claim for each leaf, behind the lanes-claims flag ([#9474](https://github.com/corekraft/kore/issues/9474)) ([73b11ee](https://github.com/corekraft/kore/commit/73b11eebdc0d759b96d3b6890ac2d9fcfbf6f16d)), closes [#7466](https://github.com/corekraft/kore/issues/7466)
* **lanes:** the GitHub adapter reads the open pull requests and their linked issues ([#9401](https://github.com/corekraft/kore/issues/9401)) ([4bee0b2](https://github.com/corekraft/kore/commit/4bee0b200f93f911e2d812d923476c4a3845a0cf)), closes [#9373](https://github.com/corekraft/kore/issues/9373)
* **secrets:** an OpenBao role that only reads the Raft snapshot, off ([#9471](https://github.com/corekraft/kore/issues/9471)) ([f83be96](https://github.com/corekraft/kore/commit/f83be968d038813cfee7788934f630e0d98cab90)), closes [#2569](https://github.com/corekraft/kore/issues/2569)
* **secrets:** the openbao-snapshots flag applies to nonprod, off there ([#9459](https://github.com/corekraft/kore/issues/9459)) ([8053556](https://github.com/corekraft/kore/commit/805355653e1b7a3bc03a84b45da4825d54754621)), closes [#2569](https://github.com/corekraft/kore/issues/2569)
* **secrets:** the suborg API token store keeps, finds and rotates a token, off ([#9439](https://github.com/corekraft/kore/issues/9439)) ([71c02f9](https://github.com/corekraft/kore/commit/71c02f9ea7ade8901f05d491378638772587fdeb)), closes [#5229](https://github.com/corekraft/kore/issues/5229)
* **undercurrent:** a flag for the sign-in test user and a property for the flag state file ([#9509](https://github.com/corekraft/kore/issues/9509)) ([afa1fb8](https://github.com/corekraft/kore/commit/afa1fb827014b32561287908eba8b3a906a21ba9)), closes [#9230](https://github.com/corekraft/kore/issues/9230)
* **undercurrent:** a sign-in test user only reads ([#9540](https://github.com/corekraft/kore/issues/9540)) ([9caa19e](https://github.com/corekraft/kore/commit/9caa19e971fa29b8d80e75398ad71aab88ba46b7)), closes [#9230](https://github.com/corekraft/kore/issues/9230)
* **undercurrent:** one set of rules for the texts and links of the cockpit records ([#9039](https://github.com/corekraft/kore/issues/9039)) ([b499a8f](https://github.com/corekraft/kore/commit/b499a8f72e269f179bf359eef30f2240169ae564)), closes [#8947](https://github.com/corekraft/kore/issues/8947)
* **undercurrent:** set backup on the Undercurrent database claim ([#9076](https://github.com/corekraft/kore/issues/9076)) ([d1fbb3e](https://github.com/corekraft/kore/commit/d1fbb3ea608f34ba036444ea35db356c0fe5bb6c)), closes [#5798](https://github.com/corekraft/kore/issues/5798)
* **undercurrent:** the settings and sender check of the registration route ([#9528](https://github.com/corekraft/kore/issues/9528)) ([b30d905](https://github.com/corekraft/kore/commit/b30d905c840e061c2c94e99ebf24f8388e7a0d9d)), closes [#6791](https://github.com/corekraft/kore/issues/6791)


### Bug fixes

* **agent-runtime:** a caller above the relay connection limit reads the whole 503 answer ([#9476](https://github.com/corekraft/kore/issues/9476)) ([7b8a73e](https://github.com/corekraft/kore/commit/7b8a73e0bd6fe0237cafde0badba892f150e48f3)), closes [#9304](https://github.com/corekraft/kore/issues/9304)
* **agent-runtime:** the relay reads refused requests for a limited number of callers ([#9556](https://github.com/corekraft/kore/issues/9556)) ([6cdad1b](https://github.com/corekraft/kore/commit/6cdad1bf52fb0fc575bae9b50285fb1808273bc3)), closes [#8424](https://github.com/corekraft/kore/issues/8424)
* **agent-runtime:** the typed ticket sentence also says no branch and no commit ([#9557](https://github.com/corekraft/kore/issues/9557)) ([ebb7b3e](https://github.com/corekraft/kore/commit/ebb7b3e18435fd505366818ee391b5aa48a27231)), closes [#9529](https://github.com/corekraft/kore/issues/9529)
* **harness:** each secret scan runs with the same safe options ([#8994](https://github.com/corekraft/kore/issues/8994)) ([0c241dd](https://github.com/corekraft/kore/commit/0c241dddd0cd91a8ca70ca095cb3181030cd1581)), closes [#8388](https://github.com/corekraft/kore/issues/8388)
* **identity:** a bad body names its field, and the contract drops 401 and 403 ([#9453](https://github.com/corekraft/kore/issues/9453)) ([9ca6c04](https://github.com/corekraft/kore/commit/9ca6c040f05f7a280469091649965cf8227ff093)), closes [#9080](https://github.com/corekraft/kore/issues/9080)
* **identity:** the credential provider checks each client on each new connection ([#9429](https://github.com/corekraft/kore/issues/9429)) ([09a5440](https://github.com/corekraft/kore/commit/09a5440571a41f1d897f418ca2f1fee8147354b8)), closes [#8520](https://github.com/corekraft/kore/issues/8520)
* **identity:** the credential provider refuses a plain http Grants address and keeps its own client limits ([#9426](https://github.com/corekraft/kore/issues/9426)) ([194b4e6](https://github.com/corekraft/kore/commit/194b4e61e0deb30a56c00acceb65503eadf1127d)), closes [#8520](https://github.com/corekraft/kore/issues/8520)
* **images:** the lock usage names the app images at the digests given ([#9517](https://github.com/corekraft/kore/issues/9517)) ([3afd059](https://github.com/corekraft/kore/commit/3afd059df8172f16e1fc03f76d60618c9e569fdb)), closes [#9397](https://github.com/corekraft/kore/issues/9397)
* **kore:** a failed make step of the proof person removes its person and keeps the first error ([#9392](https://github.com/corekraft/kore/issues/9392)) ([21975d6](https://github.com/corekraft/kore/commit/21975d6a4de82578c1b5f1b7cd988d8f24d91f13)), closes [#9343](https://github.com/corekraft/kore/issues/9343)
* **lanes:** the image has the name bff ([#9490](https://github.com/corekraft/kore/issues/9490)) ([f8ec57f](https://github.com/corekraft/kore/commit/f8ec57fba03fae8fd165a20cfdd642ad4b5defea)), closes [#9451](https://github.com/corekraft/kore/issues/9451)
* the provider's errors name the setting and the fix, and a log line stays one line ([#9512](https://github.com/corekraft/kore/issues/9512)) ([27379de](https://github.com/corekraft/kore/commit/27379de776af24de6f8829b73e590e4068fdd242)), closes [#8520](https://github.com/corekraft/kore/issues/8520)


### Documentation

* **agent-runtime:** add the capability proof-check to the capabilities file of the agent runtime ([#9551](https://github.com/corekraft/kore/issues/9551)) ([1f402bb](https://github.com/corekraft/kore/commit/1f402bb9843d2e060d457fe2421854c132a6571f)), closes [#7597](https://github.com/corekraft/kore/issues/7597)
* **agent-runtime:** kore-local starts Agent Substrate and agent-runtime by itself ([#9552](https://github.com/corekraft/kore/issues/9552)) ([beff2d9](https://github.com/corekraft/kore/commit/beff2d9a76811acf8e3aa98e2538bb526175698d)), closes [#8479](https://github.com/corekraft/kore/issues/8479) [#9371](https://github.com/corekraft/kore/issues/9371)
* **agent-runtime:** many tickets in one sandbox, and the files of a code ticket ([#9499](https://github.com/corekraft/kore/issues/9499)) ([f6f45e1](https://github.com/corekraft/kore/commit/f6f45e16ecd888cb7b886b7e8583579ecc04628d))
* **agent-runtime:** the sign-in exception permits one test of a move of a signed-in sandbox ([#9472](https://github.com/corekraft/kore/issues/9472)) ([908a5d6](https://github.com/corekraft/kore/commit/908a5d6d44843d4a37abe62f423725d29b132e84)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **data-protection:** record the backup write key as a recorded exception to secrets living only in the store ([#8951](https://github.com/corekraft/kore/issues/8951)) ([b044544](https://github.com/corekraft/kore/commit/b0445445de32a68b356292e8711045969cb9e2f6)), closes [#8927](https://github.com/corekraft/kore/issues/8927)
* **identity:** record the consent under which Lanes gives tickets ([#9501](https://github.com/corekraft/kore/issues/9501)) ([7b6a390](https://github.com/corekraft/kore/commit/7b6a3902059f68a095c225de8c59391a01bf8b58)), closes [#9495](https://github.com/corekraft/kore/issues/9495)
* **images:** the image of apps/lanes is a public package ([#9503](https://github.com/corekraft/kore/issues/9503)) ([cf1eae0](https://github.com/corekraft/kore/commit/cf1eae03ecbf6b7172a5e1024c35459dff36e2ce)), closes [#9441](https://github.com/corekraft/kore/issues/9441)
* **policy:** name the chart lock route of an Argo CD-owned constraint ([#9424](https://github.com/corekraft/kore/issues/9424)) ([e400d4b](https://github.com/corekraft/kore/commit/e400d4b81bb67a18c5f96b006cb428b51fe01cea)), closes [#9413](https://github.com/corekraft/kore/issues/9413)
* **releases:** owner-main decides each change to the live site ([#9500](https://github.com/corekraft/kore/issues/9500)) ([8ef68c2](https://github.com/corekraft/kore/commit/8ef68c2e95a768e5dce00351353a5f0ce347d66f)), closes [#9441](https://github.com/corekraft/kore/issues/9441)
* **secrets:** each environment has its own root key and read token ([#9447](https://github.com/corekraft/kore/issues/9447)) ([4b6db03](https://github.com/corekraft/kore/commit/4b6db03fb2b59a7aaf0f39511cf4fe453a29e9aa)), closes [#6621](https://github.com/corekraft/kore/issues/6621)
* **secrets:** only a person writes a worker credential ([#9448](https://github.com/corekraft/kore/issues/9448)) ([924fb04](https://github.com/corekraft/kore/commit/924fb040e00e78c5db8c9e76cdfd0de000ddd7cc)), closes [#9368](https://github.com/corekraft/kore/issues/9368)
* **undercurrent:** enter the capability undercurrent/lane-drill-in at state decided ([#9473](https://github.com/corekraft/kore/issues/9473)) ([849dcc2](https://github.com/corekraft/kore/commit/849dcc2fc668c02eb53f802d8ba33ea328b17158)), closes [#7261](https://github.com/corekraft/kore/issues/7261)
* **undercurrent:** the Service record delivers Undercurrent, not a catalog entry ([#9446](https://github.com/corekraft/kore/issues/9446)) ([084a2d2](https://github.com/corekraft/kore/commit/084a2d28f9d2432effcbd3e242adb21212536b6a)), closes [#9442](https://github.com/corekraft/kore/issues/9442)

## [0.88.0](https://github.com/corekraft/kore/compare/v0.87.0...v0.88.0) (2026-12-27)


### Features

* **agent-runtime:** a marked agent sandbox gets its work by ticket number only ([#9308](https://github.com/corekraft/kore/issues/9308)) ([2a6e89c](https://github.com/corekraft/kore/commit/2a6e89cdbab2ea6178c74f18d707ea0586c117da)), closes [#9294](https://github.com/corekraft/kore/issues/9294) [#8519](https://github.com/corekraft/kore/issues/8519)
* **agent-runtime:** complete the agent sandbox for its first ticket ([#9332](https://github.com/corekraft/kore/issues/9332)) ([cc8cb5f](https://github.com/corekraft/kore/commit/cc8cb5f394ca61be6e2ead5f346488d430ed988a)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod publishes the agent-runtime image ([#9338](https://github.com/corekraft/kore/issues/9338)) ([4a33548](https://github.com/corekraft/kore/commit/4a335483843c670bc2457cb336be102f3256c6e1)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod publishes the agent-runtime image ([#9362](https://github.com/corekraft/kore/issues/9362)) ([da171cf](https://github.com/corekraft/kore/commit/da171cff116f60400c172856e52f11f1113e1702)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod stops publishing the agent-runtime image ([#9339](https://github.com/corekraft/kore/issues/9339)) ([9de6adf](https://github.com/corekraft/kore/commit/9de6adf584d931be529cd311be902c13b007086a)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod stops publishing the agent-runtime image ([#9365](https://github.com/corekraft/kore/issues/9365)) ([6d071d7](https://github.com/corekraft/kore/commit/6d071d750e55e1a9857b56766768be35c97b6f01)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod turns agent-runtime.sandbox-api on ([#9291](https://github.com/corekraft/kore/issues/9291)) ([9afd998](https://github.com/corekraft/kore/commit/9afd998a227271c5be288ed4723e82f36eaa9036)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod turns on the Substrate and caller-token flags ([#9290](https://github.com/corekraft/kore/issues/9290)) ([36cd71b](https://github.com/corekraft/kore/commit/36cd71bcfe2d96d3e25c124491611f1df3911ece)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** the person fetches the checked result of a ticket work by the API ([#9355](https://github.com/corekraft/kore/issues/9355)) ([f45ba42](https://github.com/corekraft/kore/commit/f45ba4277f8768073a4a0bec6562784307ce20a0)), closes [#8519](https://github.com/corekraft/kore/issues/8519)
* **agent-runtime:** turn on the agent-runtime service on kore-nonprod ([#9260](https://github.com/corekraft/kore/issues/9260)) ([86588d3](https://github.com/corekraft/kore/commit/86588d3ddd0223c58cbc69c46a41ea4618bf9b95)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-terminal:** the terminal command names its agent sandbox in hc ([#9357](https://github.com/corekraft/kore/issues/9357)) ([b085751](https://github.com/corekraft/kore/commit/b085751aa0129d654654a1332b3c58c58e336ec1)), closes [#9315](https://github.com/corekraft/kore/issues/9315)
* **agents:** the stage ledger stream and warning commands with their specs ([#9269](https://github.com/corekraft/kore/issues/9269)) ([030a008](https://github.com/corekraft/kore/commit/030a0089999f43810096bcecfaa987a1ddf72470)), closes [#9263](https://github.com/corekraft/kore/issues/9263)
* **backup:** the request watcher serves behind its hook flag, with freshness metrics and the golden-path hook ([#9001](https://github.com/corekraft/kore/issues/9001)) ([34c8ec1](https://github.com/corekraft/kore/commit/34c8ec1feea1274e585186a7a900c09a12a9c76f)), closes [#8983](https://github.com/corekraft/kore/issues/8983)
* **ci:** the Undercurrent outside check is behind undercurrent.outside-check, off, and its probe writes the daily line to the job summary ([#8748](https://github.com/corekraft/kore/issues/8748)) ([4ab60cf](https://github.com/corekraft/kore/commit/4ab60cf13dec602ada09de207357e197065cbfb4)), closes [#5802](https://github.com/corekraft/kore/issues/5802)
* **cockpit:** harness cockpit watch posts the top line and the lane row each 4 minutes ([#8969](https://github.com/corekraft/kore/issues/8969)) ([208fb82](https://github.com/corekraft/kore/commit/208fb8257f91f0659728b7ae2a24f547b0c1d5c4)), closes [#8718](https://github.com/corekraft/kore/issues/8718)
* **config:** an approved image may name one next digest for the release mirror to copy ([#9348](https://github.com/corekraft/kore/issues/9348)) ([5117f24](https://github.com/corekraft/kore/commit/5117f24426b68405fa70b962f34b69423ff44d50)), closes [#9347](https://github.com/corekraft/kore/issues/9347)
* **config:** the approved list names the next digests of the agent-runtime images ([#9386](https://github.com/corekraft/kore/issues/9386)) ([f06be4c](https://github.com/corekraft/kore/commit/f06be4c39fc1ae286d8d0d77e8cacdee2665fc4d)), closes [#9347](https://github.com/corekraft/kore/issues/9347)
* **golden-path:** the workload chart can limit who reaches an app and its database ([#9318](https://github.com/corekraft/kore/issues/9318)) ([9aacc87](https://github.com/corekraft/kore/commit/9aacc87b313d0383b8e29fee8cad94498a3ba468)), closes [#9317](https://github.com/corekraft/kore/issues/9317)
* **kore:** golden-path-digest-pr applies to nonprod, with the flag still off ([#8832](https://github.com/corekraft/kore/issues/8832)) ([3236c3e](https://github.com/corekraft/kore/commit/3236c3ed0acdef47e0e7db80d0f693ce2f3340e1)), closes [#8015](https://github.com/corekraft/kore/issues/8015)
* **lanes:** land batch 3, weight keys, the contract fake, the linked-issues read and the lane limit record ([#9241](https://github.com/corekraft/kore/issues/9241)) ([129ff3e](https://github.com/corekraft/kore/commit/129ff3e6c99ca4397a6ddf552fe9c808a08a2e75)), closes [#8631](https://github.com/corekraft/kore/issues/8631) [#7529](https://github.com/corekraft/kore/issues/7529) [#7692](https://github.com/corekraft/kore/issues/7692) [#8199](https://github.com/corekraft/kore/issues/8199)
* **lanes:** the subject builder fills the four optional lists ([#9215](https://github.com/corekraft/kore/issues/9215)) ([df16e0c](https://github.com/corekraft/kore/commit/df16e0c89a1e6da4aa6b8efdd0dbbd91e8828a75)), closes [#8727](https://github.com/corekraft/kore/issues/8727)
* **prod-answer-check:** a timed run asks prod every 30 minutes and fails after three tries with no answer ([#8777](https://github.com/corekraft/kore/issues/8777)) ([0594433](https://github.com/corekraft/kore/commit/05944339187a94cb406521123bd73412811e0270)), closes [#8706](https://github.com/corekraft/kore/issues/8706)
* **secrets:** the credential provider apply refuses a stack with changes or hidden git bits ([#9214](https://github.com/corekraft/kore/issues/9214)) ([de72c04](https://github.com/corekraft/kore/commit/de72c04ccb617f2ac334a414e5bedc3249a69810)), closes [#8388](https://github.com/corekraft/kore/issues/8388)
* **secrets:** the credential provider apply refuses each unsafe run and applies nothing yet ([#9202](https://github.com/corekraft/kore/issues/9202)) ([0ea4de2](https://github.com/corekraft/kore/commit/0ea4de205679e352de30bfe4878aad743504441c)), closes [#8388](https://github.com/corekraft/kore/issues/8388)
* **undercurrent:** a user can sign out, and a session ends after eight hours ([#8890](https://github.com/corekraft/kore/issues/8890)) ([73357e8](https://github.com/corekraft/kore/commit/73357e81c7d5043fbd4b0134340ea1b33c2c8771)), closes [#8773](https://github.com/corekraft/kore/issues/8773)


### Bug fixes

* **agent-runtime:** the relay reads the folder of Claude Code from /proc when hc names no foreground ([#9359](https://github.com/corekraft/kore/issues/9359)) ([695e104](https://github.com/corekraft/kore/commit/695e104d69df9ec00159c5444a6326fa1ce38eef)), closes [#9358](https://github.com/corekraft/kore/issues/9358) [#9358](https://github.com/corekraft/kore/issues/9358)
* **agent-runtime:** the work relay names the sandbox actor and makes the same check as the terminal ([#9353](https://github.com/corekraft/kore/issues/9353)) ([2605248](https://github.com/corekraft/kore/commit/2605248a0a9fcecddf0c79dd7bd8cb7d93b1fbf8)), closes [#9352](https://github.com/corekraft/kore/issues/9352) [#9352](https://github.com/corekraft/kore/issues/9352)
* **agent-runtime:** update the base image and libraries of the service image ([#9319](https://github.com/corekraft/kore/issues/9319)) ([81e7531](https://github.com/corekraft/kore/commit/81e7531284a3f66e419bb53b32a487cdeff00cbd)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **cockpit:** a skipped post run no longer tells the reader to set the publish variable ([#9333](https://github.com/corekraft/kore/issues/9333)) ([e6ee19a](https://github.com/corekraft/kore/commit/e6ee19a1e1c717965848eaf2c1cd4f2659f919c1)), closes [#5181](https://github.com/corekraft/kore/issues/5181) [#9330](https://github.com/corekraft/kore/issues/9330)
* **harness:** a gh call of the cockpit publishers ends after 60 seconds ([#8959](https://github.com/corekraft/kore/issues/8959)) ([e65d467](https://github.com/corekraft/kore/commit/e65d46713e8ba963eda470e7615f25589aa86183)), closes [#8718](https://github.com/corekraft/kore/issues/8718)
* **harness:** a production flag turn-on is declared as an activation ([#9207](https://github.com/corekraft/kore/issues/9207)) ([b50b0a4](https://github.com/corekraft/kore/commit/b50b0a49418447f70b8a8074b35dd0522da5551a))
* **harness:** integration path filter starts the harness tier for files its specs read ([#9354](https://github.com/corekraft/kore/issues/9354)) ([0bc114a](https://github.com/corekraft/kore/commit/0bc114a65582059ae8f19c354b5121fa886c9d14)), closes [#9337](https://github.com/corekraft/kore/issues/9337)
* **harness:** the trust parts name the cause of an unreadable read and test their notices (part C of 8963) ([#9074](https://github.com/corekraft/kore/issues/9074)) ([25683ee](https://github.com/corekraft/kore/commit/25683ee8931c247dd44523e4b57265a9be9a74e5)), closes [#8963](https://github.com/corekraft/kore/issues/8963)
* **identity:** a refused worker identity names its true state, and the URI length test can fail ([#8942](https://github.com/corekraft/kore/issues/8942)) ([6beeb44](https://github.com/corekraft/kore/commit/6beeb44f018c9f451bacdd682d456f7f8c2fbe9b)), closes [#8931](https://github.com/corekraft/kore/issues/8931)
* **identity:** the service refuses a blank or control sandbox id, and the launcher test checks the answer status ([#8943](https://github.com/corekraft/kore/issues/8943)) ([63c902f](https://github.com/corekraft/kore/commit/63c902f9bf25adf15da1c54aa9995f13589843e1)), closes [#8937](https://github.com/corekraft/kore/issues/8937)
* **images:** the image eval accepts a flag turn-on that changes no file of the app ([#9369](https://github.com/corekraft/kore/issues/9369)) ([808fdae](https://github.com/corekraft/kore/commit/808fdaeb29f14b7be94277515a847cb2681371bc)), closes [#9341](https://github.com/corekraft/kore/issues/9341)
* **infra:** the kore-nonprod state disk is 10 GiB ([#9284](https://github.com/corekraft/kore/issues/9284)) ([7f29d0d](https://github.com/corekraft/kore/commit/7f29d0d5d07b5b57cee59404040e6589b33d7005)), closes [#8479](https://github.com/corekraft/kore/issues/8479) [#8479](https://github.com/corekraft/kore/issues/8479)
* **kore:** the Keycloak test users run on the local profile only ([#9324](https://github.com/corekraft/kore/issues/9324)) ([398d51f](https://github.com/corekraft/kore/commit/398d51fd7aea854da215f0c89803395af75c4fec)), closes [#9313](https://github.com/corekraft/kore/issues/9313)
* **kore:** the proof person follows a redirect only to the origin of the issuer ([#9205](https://github.com/corekraft/kore/issues/9205)) ([74de3f0](https://github.com/corekraft/kore/commit/74de3f09a3de761bd67e44e34e9ad875eb5b6fd7)), closes [#9118](https://github.com/corekraft/kore/issues/9118)
* **kore:** the proof person make step takes the service namespace from the catalog ([#9345](https://github.com/corekraft/kore/issues/9345)) ([69e10a7](https://github.com/corekraft/kore/commit/69e10a789813ac908a2eb28de242409f81290997)), closes [#9343](https://github.com/corekraft/kore/issues/9343)
* **kore:** the proof person messages name the full make command ([#9325](https://github.com/corekraft/kore/issues/9325)) ([8ebca9b](https://github.com/corekraft/kore/commit/8ebca9b9d1d15520574b54ba41dfd8aaec5e05d7)), closes [#9322](https://github.com/corekraft/kore/issues/9322)


### Documentation

* **agent-runtime:** record one ended workstation exception for the object store keys ([#9298](https://github.com/corekraft/kore/issues/9298)) ([e8707ca](https://github.com/corekraft/kore/commit/e8707ca03cc0957ecf266d03b0565c7f4700854e))
* **factory:** record why the strict status check policy stays off ([#9281](https://github.com/corekraft/kore/issues/9281)) ([63b7511](https://github.com/corekraft/kore/commit/63b75111ff060e87f044f382505aa9026c4dc8e4)), closes [#9272](https://github.com/corekraft/kore/issues/9272)
* **host-node:** kore-agent-runner stays separate from kore-nonprod ([#9367](https://github.com/corekraft/kore/issues/9367)) ([c006d3c](https://github.com/corekraft/kore/commit/c006d3c70b83fb351907103b04af4a0881e4445a))

## [0.87.0](https://github.com/corekraft/kore/compare/v0.86.0...v0.87.0) (2026-12-26)


### Features

* **agent-runtime:** a command opens the terminal of an agent sandbox that is marked for sign-in ([#8995](https://github.com/corekraft/kore/issues/8995)) ([f7b39f7](https://github.com/corekraft/kore/commit/f7b39f70374a9a8b773ae438dbd2e663208edb7e)), closes [#8564](https://github.com/corekraft/kore/issues/8564)
* **agent-runtime:** kore-nonprod names the mirrored agent-runtime images, with the Substrate setup closed ([#9128](https://github.com/corekraft/kore/issues/9128)) ([7f4a3e3](https://github.com/corekraft/kore/commit/7f4a3e349c7f8f09f246b783142ead04bf3119ce)), closes [#8479](https://github.com/corekraft/kore/issues/8479) [#8567](https://github.com/corekraft/kore/issues/8567)
* **agent-runtime:** kore-nonprod publishes the agent-runtime image ([#9271](https://github.com/corekraft/kore/issues/9271)) ([1e9d3d7](https://github.com/corekraft/kore/commit/1e9d3d7b999b7e0fa613ca8e1c0269b6072201a7)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod sets the person client and caller keys, no GitHub range ([#9163](https://github.com/corekraft/kore/issues/9163)) ([27da170](https://github.com/corekraft/kore/commit/27da1709b0cd3d2b874205e8becc7735013d27fa)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** kore-nonprod stops publishing the agent-runtime image ([#9274](https://github.com/corekraft/kore/issues/9274)) ([8ee7861](https://github.com/corekraft/kore/commit/8ee7861b43def726fb55da67737dcb8bd275f11e)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** the image of an agent sandbox sets the managed settings of Claude Code to off ([#9161](https://github.com/corekraft/kore/issues/9161)) ([4f7efd2](https://github.com/corekraft/kore/commit/4f7efd2d61038ea135003b6fe5120ad3eabd7430)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** the service of kore-nonprod serves HTTPS while its flag is on ([#9162](https://github.com/corekraft/kore/issues/9162)) ([d9e8083](https://github.com/corekraft/kore/commit/d9e8083577cf14d90b526fd9d4ecfeaed99e693e)), closes [#8563](https://github.com/corekraft/kore/issues/8563)
* **identity:** turn the kore-terminal client on in kore-nonprod ([#9210](https://github.com/corekraft/kore/issues/9210)) ([abf0ef6](https://github.com/corekraft/kore/commit/abf0ef618977a30ba3abea9cc0f33e965cba2a7f)), closes [#9170](https://github.com/corekraft/kore/issues/9170) [#9170](https://github.com/corekraft/kore/issues/9170)
* **identity:** turn the operator client on in kore-nonprod ([#9211](https://github.com/corekraft/kore/issues/9211)) ([f336d1b](https://github.com/corekraft/kore/commit/f336d1b589a46d6b778d0ffc308a0a01f0d6eabe)), closes [#9170](https://github.com/corekraft/kore/issues/9170) [#9170](https://github.com/corekraft/kore/issues/9170)
* **images:** the image scan core runs the scans and judges them under one budget ([#9225](https://github.com/corekraft/kore/issues/9225)) ([1d3f11f](https://github.com/corekraft/kore/commit/1d3f11f37c85d547ae1e0a8bf5559a8da9d6e697)), closes [#9048](https://github.com/corekraft/kore/issues/9048)
* **judge:** refuse a nonprod app flag turn-on that the app does not declare or prod has on ([#8845](https://github.com/corekraft/kore/issues/8845)) ([e3a5591](https://github.com/corekraft/kore/commit/e3a5591d08a9dddabfffb18ed9c6244ccc91440c)), closes [#6005](https://github.com/corekraft/kore/issues/6005)
* **lanes:** land batch 1, ten approved Lanes, harness and CI changes ([#9237](https://github.com/corekraft/kore/issues/9237)) ([9f3b13f](https://github.com/corekraft/kore/commit/9f3b13feedd729167f5086a7a446e2923ffff3f2)), closes [#7487](https://github.com/corekraft/kore/issues/7487) [#8388](https://github.com/corekraft/kore/issues/8388) [#8449](https://github.com/corekraft/kore/issues/8449) [#8549](https://github.com/corekraft/kore/issues/8549) [#8582](https://github.com/corekraft/kore/issues/8582) [#8727](https://github.com/corekraft/kore/issues/8727) [#8944](https://github.com/corekraft/kore/issues/8944) [#9092](https://github.com/corekraft/kore/issues/9092) [#9194](https://github.com/corekraft/kore/issues/9194)
* **platform:** the flag file of an environment reaches the agent-runtime service ([#9227](https://github.com/corekraft/kore/issues/9227)) ([b546c32](https://github.com/corekraft/kore/commit/b546c329b88b04f0581c29716f4c04c911483d4c)), closes [#9226](https://github.com/corekraft/kore/issues/9226) [#8474](https://github.com/corekraft/kore/issues/8474)


### Bug fixes

* **agent-runtime:** limit the router's answer, and keep command output out of errors ([#9262](https://github.com/corekraft/kore/issues/9262)) ([cb44c8d](https://github.com/corekraft/kore/commit/cb44c8d99fd6a46932f165f564ac4f4e5117bdd4)), closes [#8434](https://github.com/corekraft/kore/issues/8434) [#8410](https://github.com/corekraft/kore/issues/8410) [#8434](https://github.com/corekraft/kore/issues/8434)
* **agent-runtime:** platform up follows the API address for Agent Substrate and stops without it ([#9141](https://github.com/corekraft/kore/issues/9141)) ([2f96f40](https://github.com/corekraft/kore/commit/2f96f40453cf96cc9ef4d4369a41bb097725bf7c)), closes [#8567](https://github.com/corekraft/kore/issues/8567)
* **images:** a recorded correction sets the safety pattern of one commit ([#9279](https://github.com/corekraft/kore/issues/9279)) ([94f8283](https://github.com/corekraft/kore/commit/94f8283ddb8769ee027a1c56ae20532fae62dd07))


### Refactoring

* **secrets:** the credential-provider stack spec reads its helpers from a support file ([#9201](https://github.com/corekraft/kore/issues/9201)) ([976b06a](https://github.com/corekraft/kore/commit/976b06af9437755c73259009aa0ec77564a461b1)), closes [#8388](https://github.com/corekraft/kore/issues/8388)


### Documentation

* a tool in this repository is written in TypeScript ([#9278](https://github.com/corekraft/kore/issues/9278)) ([275ee6e](https://github.com/corekraft/kore/commit/275ee6ea0023ec042a52947fb805eeb644809756))
* **adr:** decide that every change keeps the platform and each app available ([#8862](https://github.com/corekraft/kore/issues/8862)) ([c2ce3bd](https://github.com/corekraft/kore/commit/c2ce3bd92fd2f679e5ab291905d690f292f674b9)), closes [#5684](https://github.com/corekraft/kore/issues/5684)
* **agent-runtime:** record 0403 says the flag is on in kore-nonprod ([#9252](https://github.com/corekraft/kore/issues/9252)) ([6011662](https://github.com/corekraft/kore/commit/60116629b11137168aa5e2ba40f30229e6061051)), closes [#9170](https://github.com/corekraft/kore/issues/9170)
* **agent-runtime:** record the stop of the two Substrate stores on kore-nonprod ([#9231](https://github.com/corekraft/kore/issues/9231)) ([4eb7b2e](https://github.com/corekraft/kore/commit/4eb7b2e9c4965bb5b3f0484c7a9acfaee1456cd2)), closes [#9122](https://github.com/corekraft/kore/issues/9122)
* **app-release:** an app test agent runs the spec.md paths of each published app on kore-nonprod ([#8865](https://github.com/corekraft/kore/issues/8865)) ([92fce69](https://github.com/corekraft/kore/commit/92fce6981d8e3d63ebe084ff8601d1734dc7314e)), closes [#5494](https://github.com/corekraft/kore/issues/5494)
* **host-node:** record that the Kata agent sandbox node role is removed ([#9071](https://github.com/corekraft/kore/issues/9071)) ([440626f](https://github.com/corekraft/kore/commit/440626fd424d6641dbbeeda6db885eb040692460)), closes [#8840](https://github.com/corekraft/kore/issues/8840) [#8840](https://github.com/corekraft/kore/issues/8840)
* **identity:** record the nonprod caller client ideas and the ticket that turns them on ([#9176](https://github.com/corekraft/kore/issues/9176)) ([53ec6e8](https://github.com/corekraft/kore/commit/53ec6e8f8d0504b1c0931f2f2becc6764532bbdf)), closes [#9170](https://github.com/corekraft/kore/issues/9170)
* **images:** the report stays private ([#9070](https://github.com/corekraft/kore/issues/9070)) ([dea0149](https://github.com/corekraft/kore/commit/dea01496f3621064c28b4cffe51dc9a9db49981d)), closes [#9048](https://github.com/corekraft/kore/issues/9048)
* **infra:** a dry run of the VM list prints the wanted and present limits ([#9068](https://github.com/corekraft/kore/issues/9068)) ([b93e1b7](https://github.com/corekraft/kore/commit/b93e1b7bd178e70a1489afff6056fafca0c8bf7a)), closes [#8816](https://github.com/corekraft/kore/issues/8816)
* **secrets:** record the one-time production database copy as an exception ([#8876](https://github.com/corekraft/kore/issues/8876)) ([7f02116](https://github.com/corekraft/kore/commit/7f0211607dc1c8390e70806712fd831d4758f451)), closes [#8824](https://github.com/corekraft/kore/issues/8824)

## [0.86.0](https://github.com/corekraft/kore/compare/v0.85.0...v0.86.0) (2026-12-25)


### Features

* **agent-runtime:** a route gives the owner notices of the caller's suborg, to read only ([#9054](https://github.com/corekraft/kore/issues/9054)) ([fba2d56](https://github.com/corekraft/kore/commit/fba2d56dbd8e66b395e1a6b89763e50ebb66bd17)), closes [#8493](https://github.com/corekraft/kore/issues/8493)
* **agent-runtime:** a script gives each new notice of a marked agent sandbox to the owner ([#8681](https://github.com/corekraft/kore/issues/8681)) ([5174e77](https://github.com/corekraft/kore/commit/5174e772a2d5b50b6809036b73b7941bf91ad758)), closes [#8493](https://github.com/corekraft/kore/issues/8493)
* **agent-runtime:** install the Agent Substrate router, which admits only agent-runtime, off ([#9047](https://github.com/corekraft/kore/issues/9047)) ([1561b45](https://github.com/corekraft/kore/commit/1561b4516679f99fac76220d7a6b09e42368b92b)), closes [#8566](https://github.com/corekraft/kore/issues/8566)
* **agent-runtime:** kore-nonprod installs Agent Substrate with no setup account ([#9105](https://github.com/corekraft/kore/issues/9105)) ([c8a48ed](https://github.com/corekraft/kore/commit/c8a48ed9d8a5cb7c1977fc698510be45b5fc0e25)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** kore-nonprod learns the service as a platform component, off ([#8922](https://github.com/corekraft/kore/issues/8922)) ([aeaf220](https://github.com/corekraft/kore/commit/aeaf2209dd2784351a7d38b9eb86b0f5a5256c3c)), closes [#7369](https://github.com/corekraft/kore/issues/7369)
* **agent-runtime:** kore-nonprod names the mirrored images of agent substrate ([#8919](https://github.com/corekraft/kore/issues/8919)) ([6b85670](https://github.com/corekraft/kore/commit/6b856703b75097f0d36db08e1299e7577fb23382)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** kore-nonprod publishes the agent-runtime image ([#9110](https://github.com/corekraft/kore/issues/9110)) ([8288179](https://github.com/corekraft/kore/commit/8288179ea2393c79d5a54af01b9ca66d7ad932d9)), closes [#8378](https://github.com/corekraft/kore/issues/8378)
* **agent-runtime:** kore-nonprod publishes the agent-runtime image ([#9149](https://github.com/corekraft/kore/issues/9149)) ([5fc47a5](https://github.com/corekraft/kore/commit/5fc47a5e19f986222c09c933dd84408c1e4ff2b7)), closes [#8378](https://github.com/corekraft/kore/issues/8378)
* **agent-runtime:** kore-nonprod stops publishing the agent-runtime image ([#9119](https://github.com/corekraft/kore/issues/9119)) ([3f0d57e](https://github.com/corekraft/kore/commit/3f0d57ee66a9be232e05d9692f7846884f36eee1)), closes [#8378](https://github.com/corekraft/kore/issues/8378)
* **agent-runtime:** kore-nonprod stops publishing the agent-runtime image ([#9150](https://github.com/corekraft/kore/issues/9150)) ([3508557](https://github.com/corekraft/kore/commit/35085572b495b50e14e33a1c782fda888b6c2bb0)), closes [#8378](https://github.com/corekraft/kore/issues/8378)
* **agent-runtime:** list and read the golden snapshot store ([#9140](https://github.com/corekraft/kore/issues/9140)) ([4275f7e](https://github.com/corekraft/kore/commit/4275f7e9d07ec4b98bf1150bb08a940d8c725d12)), closes [#8567](https://github.com/corekraft/kore/issues/8567)
* **agent-runtime:** one list of the forms of a Claude credential, and the scan of a push and a comment ([#8662](https://github.com/corekraft/kore/issues/8662)) ([666d677](https://github.com/corekraft/kore/commit/666d677e7da56930652bb427af5273a61759fd0d)), closes [#8500](https://github.com/corekraft/kore/issues/8500)
* **agent-runtime:** publish with the app image workflow that signs in the legacy form ([#9081](https://github.com/corekraft/kore/issues/9081)) ([0f4a232](https://github.com/corekraft/kore/commit/0f4a232811446da575eecd9eb13ddae6db4dcb4c)), closes [#1884](https://github.com/corekraft/kore/issues/1884)
* **agent-runtime:** record each golden snapshot once ([#9139](https://github.com/corekraft/kore/issues/9139)) ([dfd2484](https://github.com/corekraft/kore/commit/dfd2484adb4a8d3fd9df06c8ee574697359f0ecb)), closes [#8567](https://github.com/corekraft/kore/issues/8567)
* **agent-runtime:** run the golden digest Job in one mode ([#9142](https://github.com/corekraft/kore/issues/9142)) ([fb0c4f0](https://github.com/corekraft/kore/commit/fb0c4f00e3307b0c5a8f71cf8c108c8a1290d8a4)), closes [#8567](https://github.com/corekraft/kore/issues/8567)
* **agent-runtime:** the chart takes the limits of the service from values ([#8921](https://github.com/corekraft/kore/issues/8921)) ([bed3678](https://github.com/corekraft/kore/commit/bed3678c14603ec264f4ac83b70187c8768dc216)), closes [#8568](https://github.com/corekraft/kore/issues/8568)
* **agent-runtime:** the flagged publish covers the image of an agent sandbox too ([#9040](https://github.com/corekraft/kore/issues/9040)) ([9d9047b](https://github.com/corekraft/kore/commit/9d9047b46e85eff9019e509a04302b9b953da601)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** the golden digest Job hashes a snapshot and keeps its record ([#9129](https://github.com/corekraft/kore/issues/9129)) ([b1d0b57](https://github.com/corekraft/kore/commit/b1d0b57fbea5226c170e1991f048a64e03175d59)), closes [#8567](https://github.com/corekraft/kore/issues/8567)
* **agent-runtime:** the pool Job makes the object store keys with a closed and an open identities file, off ([#8669](https://github.com/corekraft/kore/issues/8669)) ([0bd7cc3](https://github.com/corekraft/kore/commit/0bd7cc34a12f7656bb69992bdb703e7e66151608)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** the service reads its atespace and template from the Substrate setup ([#9088](https://github.com/corekraft/kore/issues/9088)) ([86c48a0](https://github.com/corekraft/kore/commit/86c48a0314adf3e07954216c76de297deddf0da2)), closes [#8562](https://github.com/corekraft/kore/issues/8562)
* **agent-runtime:** the Substrate egress gateway, off, lets out only the service's listed hosts ([#9087](https://github.com/corekraft/kore/issues/9087)) ([a052580](https://github.com/corekraft/kore/commit/a0525802bf3781516ab8e03dff5b6f40d79f517b)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** the workload chart takes an optional startup probe, empty by default ([#9136](https://github.com/corekraft/kore/issues/9136)) ([918fbb6](https://github.com/corekraft/kore/commit/918fbb6dca4dbfad1899820977247fceb87afdcb)), closes [#9104](https://github.com/corekraft/kore/issues/9104)
* **backup:** check a gzip backup's manifest and read its bytes, and say in the record how a damaged gzip object is reported ([#8674](https://github.com/corekraft/kore/issues/8674)) ([f863468](https://github.com/corekraft/kore/commit/f86346819f432937f8f007c80b83c83ba07fd674)), closes [#5840](https://github.com/corekraft/kore/issues/5840)
* **backup:** list the backup bucket with object sizes, every page, and refuse a reply that is not a listing ([#8658](https://github.com/corekraft/kore/issues/8658)) ([a48f6e3](https://github.com/corekraft/kore/commit/a48f6e3f9e3f4a2d81b1473b729bf0116982f3ab)), closes [#5838](https://github.com/corekraft/kore/issues/5838)
* **backup:** the request records the uid of the Job it created on its status ([#8615](https://github.com/corekraft/kore/issues/8615)) ([0be981f](https://github.com/corekraft/kore/commit/0be981fe3fc70df1f4f1e049dc2b1ba57e50a777)), closes [#6841](https://github.com/corekraft/kore/issues/6841)
* **cli:** the loginCommand module refuses while kore-login is off and runs the device grant when it is on ([#8134](https://github.com/corekraft/kore/issues/8134)) ([792dfe2](https://github.com/corekraft/kore/commit/792dfe2a1e3bbaaf02a7b2fae94cb137980a2105)), closes [#7804](https://github.com/corekraft/kore/issues/7804) [#7804](https://github.com/corekraft/kore/issues/7804)
* **golden-path:** a projected token with its own audience in the workload chart ([#8577](https://github.com/corekraft/kore/issues/8577)) ([f7eddc9](https://github.com/corekraft/kore/commit/f7eddc9de437d83dfe58d53c21305d9626a468ce)), closes [#8547](https://github.com/corekraft/kore/issues/8547)
* **harness:** a flag fails an evidence run that ran no test ([#8907](https://github.com/corekraft/kore/issues/8907)) ([52660be](https://github.com/corekraft/kore/commit/52660befdce74a9378475ff5a8fe459c5b44a568)), closes [#8765](https://github.com/corekraft/kore/issues/8765)
* **harness:** read the manifest of a holding commit and take a binary output of a command ([#8646](https://github.com/corekraft/kore/issues/8646)) ([b2d463f](https://github.com/corekraft/kore/commit/b2d463f47faa1c86951452502985e1ea6b11e544)), closes [#8519](https://github.com/corekraft/kore/issues/8519)
* **harness:** the heavy run judges its command from the caller's folder, as a direct call does ([#8818](https://github.com/corekraft/kore/issues/8818)) ([94d89a5](https://github.com/corekraft/kore/commit/94d89a5dc65c57735aa229b8186de569ba5defbb)), closes [#8721](https://github.com/corekraft/kore/issues/8721)
* **harness:** the retro scan reports secret values in transcripts by file and line, behind secret-output-check ([#8516](https://github.com/corekraft/kore/issues/8516)) ([35c6466](https://github.com/corekraft/kore/commit/35c6466ade77758e5472bce26e82cfea2e6a64a8)), closes [#6631](https://github.com/corekraft/kore/issues/6631)
* **hosts:** install the agent-panes wrapper on kore-epyc for kore-agent-runner, behind kernel-reboot-in-window ([#8619](https://github.com/corekraft/kore/issues/8619)) ([be83f4c](https://github.com/corekraft/kore/commit/be83f4cc6b8964d0b6d490fdb7040de257c480c6)), closes [#1539](https://github.com/corekraft/kore/issues/1539)
* **identity:** an agent client with the audience has token exchange off, and a switch ends it ([#8507](https://github.com/corekraft/kore/issues/8507)) ([c0d3935](https://github.com/corekraft/kore/commit/c0d39357a71405ed42fa37003227cea7dedfaedb))
* **identity:** the disabled switch ends the agent-runtime-operator client, and the record of the client names its secret exception ([#8913](https://github.com/corekraft/kore/issues/8913)) ([8817f5b](https://github.com/corekraft/kore/commit/8817f5bb051fc4822387d417a92371cfaa980684)), closes [#8776](https://github.com/corekraft/kore/issues/8776)
* **identity:** the token of an agent client holds the audience of agent-runtime and its suborg ([#8492](https://github.com/corekraft/kore/issues/8492)) ([49d6ec5](https://github.com/corekraft/kore/commit/49d6ec5d26e390fdedcf6270c75945b9593c91ef)), closes [#8457](https://github.com/corekraft/kore/issues/8457)
* **identity:** the worker identity routes of Grants behind a flag that is off, with no authentication yet ([#8515](https://github.com/corekraft/kore/issues/8515)) ([d234abd](https://github.com/corekraft/kore/commit/d234abd5854a3f5189ef6399c2ee5ad6ffb0249b)), closes [#8341](https://github.com/corekraft/kore/issues/8341)
* **images:** approve the agent-runtime images for the release mirror ([#9121](https://github.com/corekraft/kore/issues/9121)) ([613ee84](https://github.com/corekraft/kore/commit/613ee84d3745904fdfa896fa87d36795cd30bb8b)), closes [#9120](https://github.com/corekraft/kore/issues/9120)
* **images:** approve the second publish of the agent-runtime service image ([#9152](https://github.com/corekraft/kore/issues/9152)) ([1baae96](https://github.com/corekraft/kore/commit/1baae9640166c346974e71a9e2e0d5da61318ed4)), closes [#9120](https://github.com/corekraft/kore/issues/9120)
* **images:** refuse an AOT training run that passes an environment value or mounts more than the app folder ([#8761](https://github.com/corekraft/kore/issues/8761)) ([3de6e79](https://github.com/corekraft/kore/commit/3de6e79681fd3c823ef0ea68c2a650cdf69c707e)), closes [#8694](https://github.com/corekraft/kore/issues/8694)
* **judge:** give a reason for each app flag turn-on that is not counted off ([#8839](https://github.com/corekraft/kore/issues/8839)) ([13c6219](https://github.com/corekraft/kore/commit/13c6219a21fcd47a1640a3ee65d89929968f394d)), closes [#6005](https://github.com/corekraft/kore/issues/6005)
* **kore:** check a Deployment in a namespace that a readiness entry names ([#8790](https://github.com/corekraft/kore/issues/8790)) ([5afdc55](https://github.com/corekraft/kore/commit/5afdc557f1b553535f166f0caf118121a388a56a)), closes [#8567](https://github.com/corekraft/kore/issues/8567) [#8567](https://github.com/corekraft/kore/issues/8567)
* **kore:** declare the flags lanes-images and lanes-delivery, off in every environment ([#8446](https://github.com/corekraft/kore/issues/8446)) ([#8466](https://github.com/corekraft/kore/issues/8466)) ([ed88ab7](https://github.com/corekraft/kore/commit/ed88ab75040a28c67717d1bbf97d7495accba30b))
* **lanes:** a weight change under a key stores once, and a stale version is refused ([#8987](https://github.com/corekraft/kore/issues/8987)) ([0551fd5](https://github.com/corekraft/kore/commit/0551fd5d100c0aab7a9a4d921635ae4fb3fdf93a)), closes [#8631](https://github.com/corekraft/kore/issues/8631)
* **lanes:** build the lane subject of one product ([#8576](https://github.com/corekraft/kore/issues/8576)) ([0a68c4b](https://github.com/corekraft/kore/commit/0a68c4bde0533549b0992c522d8d01310b4c91db)), closes [#8450](https://github.com/corekraft/kore/issues/8450)
* **lanes:** give each GitHub issue of a request its station on the line ([#8526](https://github.com/corekraft/kore/issues/8526)) ([bfe50b1](https://github.com/corekraft/kore/commit/bfe50b13a0a8a97768446d15c6ee399e5cedc1c1)), closes [#8447](https://github.com/corekraft/kore/issues/8447)
* **lanes:** read each flag state from the mounted state file ([#8578](https://github.com/corekraft/kore/issues/8578)) ([e17b63a](https://github.com/corekraft/kore/commit/e17b63a11666986d45cab5eb99b1d3a485fba4e6)), closes [#8543](https://github.com/corekraft/kore/issues/8543)
* **lanes:** record a request in received with a key that the service mints once, part 1 ([#8726](https://github.com/corekraft/kore/issues/8726)) ([045f2cc](https://github.com/corekraft/kore/commit/045f2cc2558cb95f77b8ae675ad2313b10857873)), closes [#7487](https://github.com/corekraft/kore/issues/7487)
* **lanes:** the GitHub port lists the open pull requests with the issues they link ([#8594](https://github.com/corekraft/kore/issues/8594)) ([42f955d](https://github.com/corekraft/kore/commit/42f955dde55d69f8c774675c7a454ce282fa95a7)), closes [#7692](https://github.com/corekraft/kore/issues/7692)
* **lanes:** the MCP server passes the token of the caller to the API and passes each refusal back ([#8527](https://github.com/corekraft/kore/issues/8527)) ([d9eb3a6](https://github.com/corekraft/kore/commit/d9eb3a68dae338c09cf92954c243745c4ca21367)), closes [#7612](https://github.com/corekraft/kore/issues/7612)
* **lanes:** the pages /lanes and /lanes/&lt;product&gt;, behind lanes-view, with sign-in ([#8557](https://github.com/corekraft/kore/issues/8557)) ([425b6e5](https://github.com/corekraft/kore/commit/425b6e57ec86f16bb79d23227e5a1bbcfc11748b)), closes [#7523](https://github.com/corekraft/kore/issues/7523)
* **lanes:** the real Undercurrent adapter for the lane subject push, behind lanes-undercurrent-push ([#8545](https://github.com/corekraft/kore/issues/8545)) ([d75d995](https://github.com/corekraft/kore/commit/d75d995598993bb1296e141dc3eb6267c9151fdf)), closes [#7531](https://github.com/corekraft/kore/issues/7531)
* **openbao:** declare the openbao layers as filtered by valuesFlags, before the nonprod overlay layers rely on it ([#8488](https://github.com/corekraft/kore/issues/8488)) ([3b824ff](https://github.com/corekraft/kore/commit/3b824ffd9a50d5a1d8f8c7c8d30775469b407037)), closes [#6645](https://github.com/corekraft/kore/issues/6645)
* **platform:** name the backup namespaces in the admission gate's platform list while database-backups is on ([#8783](https://github.com/corekraft/kore/issues/8783)) ([8248915](https://github.com/corekraft/kore/commit/824891555608baac408525fa440356f1fc25cdcc)), closes [#6519](https://github.com/corekraft/kore/issues/6519)
* **platform:** the flag service route on the external Gateway, behind flag-service-gateway-route, closed until a no-token rule lands ([#8829](https://github.com/corekraft/kore/issues/8829)) ([c026b1b](https://github.com/corekraft/kore/commit/c026b1b6faf84f0ddb3ab8aa9044cb1ada70b0d7)), closes [#7799](https://github.com/corekraft/kore/issues/7799)
* **secrets:** add the OpenBao vault stack with a per-namespace policy ([#8531](https://github.com/corekraft/kore/issues/8531)) ([2d5310c](https://github.com/corekraft/kore/commit/2d5310c439ba3d44c0b9b39a2812b7b5b8d4f359)), closes [#6265](https://github.com/corekraft/kore/issues/6265)
* **secrets:** the secrets API refuses the first application value until three facts hold, behind the secrets-api flag ([#8491](https://github.com/corekraft/kore/issues/8491)) ([d7b6743](https://github.com/corekraft/kore/commit/d7b6743e2d5c8fe3d2d59e302d32e7f0f04c7abe)), closes [#6370](https://github.com/corekraft/kore/issues/6370)
* **undercurrent:** the BFF health route answers UP behind a default-off flag ([#8735](https://github.com/corekraft/kore/issues/8735)) ([f81b22c](https://github.com/corekraft/kore/commit/f81b22c4a8efa0733f72bf5dd9c1838e63a33243)), closes [#7995](https://github.com/corekraft/kore/issues/7995)
* **undercurrent:** the BFF stores the products and the domain of each service ([#8656](https://github.com/corekraft/kore/issues/8656)) ([ea94ecb](https://github.com/corekraft/kore/commit/ea94ecb2d6c4f4b81c888e0bc1153a4c87000e53)), closes [#7399](https://github.com/corekraft/kore/issues/7399)
* **undercurrent:** the cockpit publishers take their address from COCKPIT_TARGET and refuse a post with no target set ([#8668](https://github.com/corekraft/kore/issues/8668)) ([8562a4b](https://github.com/corekraft/kore/commit/8562a4ba8c17c3e951758ee70244ec0b9ceff8b9)), closes [#6784](https://github.com/corekraft/kore/issues/6784) [#6784](https://github.com/corekraft/kore/issues/6784)
* **undercurrent:** the factory record sends the completion time of the full run and of the push run ([#8643](https://github.com/corekraft/kore/issues/8643)) ([51094a5](https://github.com/corekraft/kore/commit/51094a557a84754f3d6457105f9f729661d1ccae)), closes [#8291](https://github.com/corekraft/kore/issues/8291)
* **undercurrent:** the look-first rule as a pure rule with fixtures ([#8614](https://github.com/corekraft/kore/issues/8614)) ([cf86bc1](https://github.com/corekraft/kore/commit/cf86bc1a3daf76b4204f0ba8b15835c8cb68ee14)), closes [#6813](https://github.com/corekraft/kore/issues/6813)
* **undercurrent:** the registration credential verifies a service account token against a key set that expires ([#8513](https://github.com/corekraft/kore/issues/8513)) ([dabdd10](https://github.com/corekraft/kore/commit/dabdd10514bdef17a0d82ff26b99165099f11521)), closes [#6791](https://github.com/corekraft/kore/issues/6791)
* **undercurrent:** write a change record when an idea changed ([#8655](https://github.com/corekraft/kore/issues/8655)) ([5e26ea6](https://github.com/corekraft/kore/commit/5e26ea6fe1a1a8f3dc5cc086f74b00ab79c48e0c)), closes [#5794](https://github.com/corekraft/kore/issues/5794)


### Bug fixes

* **agent-runtime:** a start waits until the agent sandbox takes a connection ([#9135](https://github.com/corekraft/kore/issues/9135)) ([9939e84](https://github.com/corekraft/kore/commit/9939e84658cce4564d28d46d574aec51553510b7)), closes [#9130](https://github.com/corekraft/kore/issues/9130)
* **agent-runtime:** a stop answers before the warm pool is filled again ([#9102](https://github.com/corekraft/kore/issues/9102)) ([21582ec](https://github.com/corekraft/kore/commit/21582ec6b141aa3a8ee2979b673aaa44a1f9aba0)), closes [#9099](https://github.com/corekraft/kore/issues/9099)
* **agent-runtime:** kore-nonprod gives the service 180 seconds to start and higher limits ([#9145](https://github.com/corekraft/kore/issues/9145)) ([2b7ae6a](https://github.com/corekraft/kore/commit/2b7ae6aa906685446f6f59838340072cc721ce2a)), closes [#9104](https://github.com/corekraft/kore/issues/9104)
* **agent-runtime:** the installer keeps the connection open and resumes a short download ([#9098](https://github.com/corekraft/kore/issues/9098)) ([a97980e](https://github.com/corekraft/kore/commit/a97980e219d3054425e751287b7b677df6379b6c)), closes [#9097](https://github.com/corekraft/kore/issues/9097)
* **agent-runtime:** the kore-terminal audience mapper names agent-runtime as a custom audience ([#9055](https://github.com/corekraft/kore/issues/9055)) ([4434162](https://github.com/corekraft/kore/commit/4434162580dabc06752faf59f9918c9cd0649885)), closes [#8563](https://github.com/corekraft/kore/issues/8563)
* **agents-housekeeping:** the worktree prune finds hc and fails when it checks no worktree ([#8991](https://github.com/corekraft/kore/issues/8991)) ([1216f09](https://github.com/corekraft/kore/commit/1216f09435b8a32108f3ff97f3bc61efd8ea6ca1)), closes [#8982](https://github.com/corekraft/kore/issues/8982)
* **backup:** refuse the own-target write and restore after the database-backups check ([#8976](https://github.com/corekraft/kore/issues/8976)) ([3d46309](https://github.com/corekraft/kore/commit/3d4630966ccc3a56a7c95144d52a6ce37cc0fedf)), closes [#8927](https://github.com/corekraft/kore/issues/8927)
* **cockpit:** count the open pull requests across up to five pages ([#8787](https://github.com/corekraft/kore/issues/8787)) ([ab65082](https://github.com/corekraft/kore/commit/ab6508211090311425210f20237dbde0e0c85d24)), closes [#8775](https://github.com/corekraft/kore/issues/8775)
* **delivery:** the app images proof removes its digest folder on every exit ([#8469](https://github.com/corekraft/kore/issues/8469)) ([5357681](https://github.com/corekraft/kore/commit/53576815baeb96dc022c2580b13c4b396ca4fed8))
* **harness:** the activation check reads the records path when it uses it ([#9077](https://github.com/corekraft/kore/issues/9077)) ([d045f4a](https://github.com/corekraft/kore/commit/d045f4a93ad8bb906ae13942cd1b130c01f614b4)), closes [#8905](https://github.com/corekraft/kore/issues/8905)
* **harness:** the budget rerun finds a test in a describe block by its report name ([#9089](https://github.com/corekraft/kore/issues/9089)) ([a5e8568](https://github.com/corekraft/kore/commit/a5e85680ffd25ad81eff5e5d9ca73b12bc88c09f)), closes [#9085](https://github.com/corekraft/kore/issues/9085)
* **host-node:** a check-mode run of epyc-vms prints the wanted and the present size of each VM ([#8868](https://github.com/corekraft/kore/issues/8868)) ([82c5876](https://github.com/corekraft/kore/commit/82c587603563125f26e60b8627df3fbf6576d728)), closes [#8816](https://github.com/corekraft/kore/issues/8816)
* **identity:** the field is unknown to the namespaced kinds; managed objects keep their orphan rule ([#9093](https://github.com/corekraft/kore/issues/9093)) ([adf8955](https://github.com/corekraft/kore/commit/adf89558ced3c04adf05e370ffd9766fde770b39)), closes [#9091](https://github.com/corekraft/kore/issues/9091)
* **identity:** the Grants image unpacks the jar, so the class path of the migration Job matches the image ([#8480](https://github.com/corekraft/kore/issues/8480)) ([93a1337](https://github.com/corekraft/kore/commit/93a13371cf9d73ff4c577f2b941c64f0e5daff1e)), closes [#8011](https://github.com/corekraft/kore/issues/8011)
* **images:** the app image workflow also signs in the form that Policy Controller reads ([#9059](https://github.com/corekraft/kore/issues/9059)) ([f74adba](https://github.com/corekraft/kore/commit/f74adba696a53b244ebcb99276517051710a8299))
* **kore:** platform charts pass the portability check with the flag on ([#8483](https://github.com/corekraft/kore/issues/8483)) ([d13a9ff](https://github.com/corekraft/kore/commit/d13a9fff3b41f95eda1e5be2bd5af8d937604031))
* **kore:** the CLI loads yaml only when it needs it, so it starts without node_modules ([#9096](https://github.com/corekraft/kore/issues/9096)) ([b6c587e](https://github.com/corekraft/kore/commit/b6c587e06287da625292b7cc0ff2c7b38ac66cc7)), closes [#9090](https://github.com/corekraft/kore/issues/9090)
* **kore:** the commit hook runs the full kore unit suite with four workers ([#9043](https://github.com/corekraft/kore/issues/9043)) ([4d27a25](https://github.com/corekraft/kore/commit/4d27a25515898ec7cf7a435107d6e0b286d74d40)), closes [#9042](https://github.com/corekraft/kore/issues/9042)
* **kore:** upgrade the service of agent-runtime when its actor template changes ([#8866](https://github.com/corekraft/kore/issues/8866)) ([cb86ebc](https://github.com/corekraft/kore/commit/cb86ebcef58c59638477e9005b3a692163c45d5d)), closes [#8567](https://github.com/corekraft/kore/issues/8567) [#8567](https://github.com/corekraft/kore/issues/8567)
* **lanes:** a late put or delete cannot hold node capacity without end ([#8536](https://github.com/corekraft/kore/issues/8536)) ([d4e07af](https://github.com/corekraft/kore/commit/d4e07af9de09038c930b66f5f6163d33536f585d)), closes [#8349](https://github.com/corekraft/kore/issues/8349)
* **lanes:** the request key in the contract has at most 32 characters ([#8496](https://github.com/corekraft/kore/issues/8496)) ([2f0c190](https://github.com/corekraft/kore/commit/2f0c190a7dea4d3202fcb74ffc8e82f6cd095c6a)), closes [#8470](https://github.com/corekraft/kore/issues/8470)
* **platform-backstage:** a Backstage start that never answers ready is restarted, behind backstage-startup-probe ([#8757](https://github.com/corekraft/kore/issues/8757)) ([819d67c](https://github.com/corekraft/kore/commit/819d67c70ee1a42dd166f6a7b9658dadd21317bb)), closes [#8705](https://github.com/corekraft/kore/issues/8705)
* **portability:** repair the red portability test on main ([#9079](https://github.com/corekraft/kore/issues/9079)) ([6033794](https://github.com/corekraft/kore/commit/603379438e88401b09b6ee3a3fdf481c564b1841)), closes [#8547](https://github.com/corekraft/kore/issues/8547)
* **release:** the release pull request closes no ticket through its body ([#9046](https://github.com/corekraft/kore/issues/9046)) ([278b7d8](https://github.com/corekraft/kore/commit/278b7d8302440f74dbb3a5997528a82f52a92941)), closes [#9044](https://github.com/corekraft/kore/issues/9044)
* **secrets:** kore app-secret refuses to write an application secret into git ([#8548](https://github.com/corekraft/kore/issues/8548)) ([524b504](https://github.com/corekraft/kore/commit/524b504d45e8c962c84026f30dea0792f29e8d5d)), closes [#8444](https://github.com/corekraft/kore/issues/8444)
* **undercurrent:** fit the cockpit screen into a phone 390 pixels wide ([#8843](https://github.com/corekraft/kore/issues/8843)) ([3dc6461](https://github.com/corekraft/kore/commit/3dc6461d5d7f379fb0b4176c2dd34ce4535a9a70)), closes [#8774](https://github.com/corekraft/kore/issues/8774)


### Refactoring

* **harness:** the activation test fixtures move to their own file ([#8905](https://github.com/corekraft/kore/issues/8905)) ([ec7a10e](https://github.com/corekraft/kore/commit/ec7a10e61703e965ffca8dc641be474aa135b080))
* **harness:** the decision commands name the trust in each call ([#9014](https://github.com/corekraft/kore/issues/9014)) ([#9033](https://github.com/corekraft/kore/issues/9033)) ([9e6a518](https://github.com/corekraft/kore/commit/9e6a518f89979d4a4eb1ec8d96d1188478a6ff75))
* **host-node:** remove the incus role, which no playbook applies ([#8528](https://github.com/corekraft/kore/issues/8528)) ([14362a8](https://github.com/corekraft/kore/commit/14362a8d0ede40cc57a8844c2f29777e71a6712b)), closes [#8175](https://github.com/corekraft/kore/issues/8175)
* **secrets:** the credential provider stack holds its names as fixed values ([#8957](https://github.com/corekraft/kore/issues/8957)) ([07e5a80](https://github.com/corekraft/kore/commit/07e5a80f80240e6394cd788f5e99ddfbc5223143)), closes [#8388](https://github.com/corekraft/kore/issues/8388)


### Documentation

* **agent-runtime:** count actor directories, and guard each sandbox with work ([#9030](https://github.com/corekraft/kore/issues/9030)) ([a2ad76d](https://github.com/corekraft/kore/commit/a2ad76d6317d626cfe1b5a22ec7ba956f9398714)), closes [#8968](https://github.com/corekraft/kore/issues/8968)
* **agent-runtime:** record that the service does all of GitHub for a marked agent sandbox ([#8579](https://github.com/corekraft/kore/issues/8579)) ([99986f2](https://github.com/corekraft/kore/commit/99986f2a7c59d82fb58aa6dab44c756a9ad85a16)), closes [#8519](https://github.com/corekraft/kore/issues/8519)
* **agent-runtime:** the exception records name who deletes, and the App key steps can be done ([#8678](https://github.com/corekraft/kore/issues/8678)) ([01a062f](https://github.com/corekraft/kore/commit/01a062fbe4c249e46d7777fe99a2d62aed1049bd)), closes [#8519](https://github.com/corekraft/kore/issues/8519)
* **agent-runtime:** the image publish text is true with agent-runtime-images on and off ([#9151](https://github.com/corekraft/kore/issues/9151)) ([72ebc7c](https://github.com/corekraft/kore/commit/72ebc7cfae5889d9f26f3f5f24e1008ad1094f91))
* **agent-runtime:** the records and the state of each ticket go to a PostgreSQL database ([#9103](https://github.com/corekraft/kore/issues/9103)) ([c1b7706](https://github.com/corekraft/kore/commit/c1b77069b12d4d9873c0802deb4f00b65af4337d))
* **agent-runtime:** the sign-in exception says who refuses a suspend ([#8670](https://github.com/corekraft/kore/issues/8670)) ([b0e2d03](https://github.com/corekraft/kore/commit/b0e2d03e9cebe8524a2593a94857da7fe6eb2275)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **ideas:** record the idea to prove observability-query-data on kore-nonprod ([#9011](https://github.com/corekraft/kore/issues/9011)) ([46a464c](https://github.com/corekraft/kore/commit/46a464c5ea045f68885f800f04f10ee799bdf7bf))
* **identity:** name the plan by title in the source line of the SPIRE server decision ([#9004](https://github.com/corekraft/kore/issues/9004)) ([53a6d50](https://github.com/corekraft/kore/commit/53a6d50c9ec20b5a549091de2a16b117cb2d8f95)), closes [#7872](https://github.com/corekraft/kore/issues/7872)
* **identity:** the worker identity record names the credential provider, not a token proxy ([#8722](https://github.com/corekraft/kore/issues/8722)) ([26ecee4](https://github.com/corekraft/kore/commit/26ecee41760c8e791659dab2bb34182d0f307099)), closes [#8316](https://github.com/corekraft/kore/issues/8316)
* **images:** record when a fixable image finding blocks a release ([#8864](https://github.com/corekraft/kore/issues/8864)) ([c47649f](https://github.com/corekraft/kore/commit/c47649f22fe7e99763156fd1e209e6a0949638f1)), closes [#5880](https://github.com/corekraft/kore/issues/5880)
* **policy:** record the two rollout hops and their gap for app admission rules ([#6752](https://github.com/corekraft/kore/issues/6752)) ([0067c59](https://github.com/corekraft/kore/commit/0067c59fc2f98549b9d8f2587e26a05e3e46da82)), closes [#6746](https://github.com/corekraft/kore/issues/6746)
* **secrets:** the age key record fixes the leak steps of the identity store key ([#8743](https://github.com/corekraft/kore/issues/8743)) ([e9c5e7f](https://github.com/corekraft/kore/commit/e9c5e7f878db798abe9274d60e18d45dae3c36c9)), closes [#7802](https://github.com/corekraft/kore/issues/7802) [#8006](https://github.com/corekraft/kore/issues/8006)
* **secrets:** the two infra secrets READMEs say no new encrypted secret enters git ([#8558](https://github.com/corekraft/kore/issues/8558)) ([5f568ec](https://github.com/corekraft/kore/commit/5f568ecd446c3fa86c28e604d16a99aa08a98a5f)), closes [#8444](https://github.com/corekraft/kore/issues/8444)
* **undercurrent:** add the signed-in nonprod cockpit pictures of 2026-12-23 ([#8767](https://github.com/corekraft/kore/issues/8767)) ([8066a35](https://github.com/corekraft/kore/commit/8066a358926953487c53ab1508350f4c0eada1b5)), closes [#5181](https://github.com/corekraft/kore/issues/5181)
* **vps:** a dry run of kore-epyc shows neither the state disk nor a new VM limit ([#8852](https://github.com/corekraft/kore/issues/8852)) ([60b1008](https://github.com/corekraft/kore/commit/60b100802cba84be598961004482d7898250c3aa)), closes [#8816](https://github.com/corekraft/kore/issues/8816)

## [0.85.0](https://github.com/corekraft/kore/compare/v0.84.0...v0.85.0) (2026-12-24)


### Features

* **agent-runtime:** a command reaches the sandbox through the Substrate router, within one deadline for the whole exchange ([#8432](https://github.com/corekraft/kore/issues/8432)) ([1b43d12](https://github.com/corekraft/kore/commit/1b43d1234049d4a80d383423c556e904d70bf7da)), closes [#7361](https://github.com/corekraft/kore/issues/7361)
* **agent-runtime:** a marked sandbox has its own end rules, and each end signs out first ([#8990](https://github.com/corekraft/kore/issues/8990)) ([df6b178](https://github.com/corekraft/kore/commit/df6b178359dfc66f4af0b4263943e1abb6e1318e)), closes [#8493](https://github.com/corekraft/kore/issues/8493)
* **agent-runtime:** a network policy for the pod of the service, and no sandbox namespace in its chart ([#8869](https://github.com/corekraft/kore/issues/8869)) ([540cdf0](https://github.com/corekraft/kore/commit/540cdf0b1e40d89db88be60ef46f79d83b1b928a)), closes [#8506](https://github.com/corekraft/kore/issues/8506)
* **agent-runtime:** a new agent sandbox gets the pinned Claude Code before its start returns ([#8939](https://github.com/corekraft/kore/issues/8939)) ([e8ee490](https://github.com/corekraft/kore/commit/e8ee490327186fd10b8b362e4af85ff951e110fe)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** a run that ends, fails or crashes ends its agent sandbox ([#8372](https://github.com/corekraft/kore/issues/8372)) ([a7cb7c2](https://github.com/corekraft/kore/commit/a7cb7c2cbe2b88fd10f03c2cd3a3990b5cadb964)), closes [#8298](https://github.com/corekraft/kore/issues/8298)
* **agent-runtime:** a script makes the Agent Substrate signing key pools in the cluster and overwrites none ([#8570](https://github.com/corekraft/kore/issues/8570)) ([c47d972](https://github.com/corekraft/kore/commit/c47d972d3ac4f305f7e4650d024ec507f9822011)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** a small relay in the sandbox image hands a command and a terminal to the hc server ([#8422](https://github.com/corekraft/kore/issues/8422)) ([432cac3](https://github.com/corekraft/kore/commit/432cac3196426dc3efbb3cc584403b81099e4afa)), closes [#7361](https://github.com/corekraft/kore/issues/7361)
* **agent-runtime:** a start asks Lanes through the admission port, and each end releases its place ([#8386](https://github.com/corekraft/kore/issues/8386)) ([bac3239](https://github.com/corekraft/kore/commit/bac323932544a3eec125dab1a57344fbda30faaf)), closes [#8343](https://github.com/corekraft/kore/issues/8343)
* **agent-runtime:** a start takes a preset or a shape, refuses a field it does not apply, and the OpenAPI file says so ([#8382](https://github.com/corekraft/kore/issues/8382)) ([a36dc21](https://github.com/corekraft/kore/commit/a36dc215aaa95a9b1af98d330040fdd6eb8cb0ae)), closes [#8312](https://github.com/corekraft/kore/issues/8312)
* **agent-runtime:** a terminal past the limit is refused, and only a websocket upgrade opens one ([#9034](https://github.com/corekraft/kore/issues/9034)) ([a062a8f](https://github.com/corekraft/kore/commit/a062a8f7fa490e33e18c141c1380bdbcfdab4c4f)), closes [#8478](https://github.com/corekraft/kore/issues/8478)
* **agent-runtime:** a TLS client for the Substrate router that presents the identity of agent-runtime ([#8429](https://github.com/corekraft/kore/issues/8429)) ([5c6184a](https://github.com/corekraft/kore/commit/5c6184a60c8062584596c31b5aaccf48d325c695)), closes [#7361](https://github.com/corekraft/kore/issues/7361)
* **agent-runtime:** build the service as a public image with Jib, and publish nothing ([#8379](https://github.com/corekraft/kore/issues/8379)) ([b542a05](https://github.com/corekraft/kore/commit/b542a05b860cba26713071eb4a3ceda19f82b408)), closes [#8378](https://github.com/corekraft/kore/issues/8378)
* **agent-runtime:** close the network of the Substrate certificate signer and atelet, off ([#8881](https://github.com/corekraft/kore/issues/8881)) ([2785bb9](https://github.com/corekraft/kore/commit/2785bb909ff69db3ecca753ccbafbb0129bbaff6)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** close the node state and the network of the Agent Substrate workers, off ([#8661](https://github.com/corekraft/kore/issues/8661)) ([0b695a6](https://github.com/corekraft/kore/commit/0b695a625a4a72ff4fa8ca1a252a0d3e0586929f)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** each actor gets an egress policy from one host list before it runs ([#8815](https://github.com/corekraft/kore/issues/8815)) ([36319de](https://github.com/corekraft/kore/commit/36319de2973ae46cc9abafecc6728a4b08f45233)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** each sandbox gets a worker identity at start and loses it at each end ([#8396](https://github.com/corekraft/kore/issues/8396)) ([b365696](https://github.com/corekraft/kore/commit/b365696bfe844b31750150d22dda866ac61f6100)), closes [#8345](https://github.com/corekraft/kore/issues/8345)
* **agent-runtime:** each start reads its flag through a flag source, not a property at start-up ([#8401](https://github.com/corekraft/kore/issues/8401)) ([a6153de](https://github.com/corekraft/kore/commit/a6153de222f4e0a8b752848a922a0e743a500084)), closes [#7369](https://github.com/corekraft/kore/issues/7369)
* **agent-runtime:** end an expired agent sandbox, and only after its archive is confirmed ([#8351](https://github.com/corekraft/kore/issues/8351)) ([bdfcc36](https://github.com/corekraft/kore/commit/bdfcc364671ff9ffdad1d629d7b62f146b81980d)), closes [#7343](https://github.com/corekraft/kore/issues/7343) [#7344](https://github.com/corekraft/kore/issues/7344)
* **agent-runtime:** install the Agent Substrate definitions and a create-only Job for the signing key pools, off ([#8589](https://github.com/corekraft/kore/issues/8589)) ([8cf30cf](https://github.com/corekraft/kore/commit/8cf30cfba42d0cef10419734fa89f27d943ae82e)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** install the pinned Agent Substrate certificate signer with a memory limit, off ([#8525](https://github.com/corekraft/kore/issues/8525)) ([54f3471](https://github.com/corekraft/kore/commit/54f34715da4d50ee932678a9b0f994e085069c0b)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** install the roles, the two servers and the golden snapshot store of Agent Substrate, off ([#8686](https://github.com/corekraft/kore/issues/8686)) ([3bcc53e](https://github.com/corekraft/kore/commit/3bcc53ed38a04b446cd25df9938715064d7030f3)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** keep the records of the agent sandboxes on a retained volume ([#8880](https://github.com/corekraft/kore/issues/8880)) ([98224e1](https://github.com/corekraft/kore/commit/98224e1d035f14ac5f463de5e359d9d4371a682a)), closes [#8506](https://github.com/corekraft/kore/issues/8506)
* **agent-runtime:** one named person opens the terminal of a marked agent sandbox ([#9041](https://github.com/corekraft/kore/issues/9041)) ([7e6119a](https://github.com/corekraft/kore/commit/7e6119ab99389896abd4c4c5c5d54784c687a5f5)), closes [#8478](https://github.com/corekraft/kore/issues/8478)
* **agent-runtime:** publish the service and sandbox images behind a flag, after a secret scan of each public image ([#8715](https://github.com/corekraft/kore/issues/8715)) ([b5e4e12](https://github.com/corekraft/kore/commit/b5e4e12e7aae9a466664c3e5f0e2e6e2b025365b))
* **agent-runtime:** run the expiry sweeper on a schedule behind the flag ([#8373](https://github.com/corekraft/kore/issues/8373)) ([faf3ed2](https://github.com/corekraft/kore/commit/faf3ed295622c48566ce79cd92cfee313fbb5208)), closes [#7705](https://github.com/corekraft/kore/issues/7705)
* **agent-runtime:** state the two flags of the service for kore-nonprod, both off ([#8595](https://github.com/corekraft/kore/issues/8595)) ([98141e2](https://github.com/corekraft/kore/commit/98141e28b4c9cc3cd0d3b4c068a4f7e4f0d3a86d)), closes [#8568](https://github.com/corekraft/kore/issues/8568)
* **agent-runtime:** Substrate setup Job, sandbox pool and template from git, rebuild steps, off ([#8902](https://github.com/corekraft/kore/issues/8902)) ([7556937](https://github.com/corekraft/kore/commit/7556937b9c3d2e77f2051aae03384774a9e681b1)), closes [#8567](https://github.com/corekraft/kore/issues/8567)
* **agent-runtime:** suspend and resume an agent sandbox, for the holder or a steerer ([#8407](https://github.com/corekraft/kore/issues/8407)) ([b2d5b19](https://github.com/corekraft/kore/commit/b2d5b19ad56ddae7ca19cddcd150e1434ea3553e)), closes [#7361](https://github.com/corekraft/kore/issues/7361)
* **agent-runtime:** the API knows its caller from a verified platform token ([#8485](https://github.com/corekraft/kore/issues/8485)) ([f2c26a8](https://github.com/corekraft/kore/commit/f2c26a8390406c148d5a926af79367c435d18333)), closes [#8456](https://github.com/corekraft/kore/issues/8456)
* **agent-runtime:** the catalog of the services that a sandbox can have ([#8363](https://github.com/corekraft/kore/issues/8363)) ([6184188](https://github.com/corekraft/kore/commit/6184188bea77977ed23fad98b7f429d676b6ea3b)), closes [#8295](https://github.com/corekraft/kore/issues/8295)
* **agent-runtime:** the flag agent-runtime.substrate selects the Substrate adapter once at start-up, off ([#8403](https://github.com/corekraft/kore/issues/8403)) ([d752969](https://github.com/corekraft/kore/commit/d75296989c883385647cbf705c6135b840a62fff)), closes [#7361](https://github.com/corekraft/kore/issues/7361)
* **agent-runtime:** the get and list calls of the API, off until the flag is on ([#8366](https://github.com/corekraft/kore/issues/8366)) ([6ee47f8](https://github.com/corekraft/kore/commit/6ee47f804ce66ac2cd67703e48efde9018f55aa6)), closes [#7700](https://github.com/corekraft/kore/issues/7700) [#7699](https://github.com/corekraft/kore/issues/7699)
* **agent-runtime:** the holder of an agent sandbox, and no other caller, runs a command in it ([#8414](https://github.com/corekraft/kore/issues/8414)) ([e889b07](https://github.com/corekraft/kore/commit/e889b075aa807ebddd2a2d0ea7f879e2ded32d22)), closes [#7361](https://github.com/corekraft/kore/issues/7361)
* **agent-runtime:** the OpenAPI file and the start call of the API, off until the flag is on ([#8359](https://github.com/corekraft/kore/issues/8359)) ([ca87714](https://github.com/corekraft/kore/commit/ca877149eac2dace9ef5cad1b54e369867646bca)), closes [#7735](https://github.com/corekraft/kore/issues/7735) [#7346](https://github.com/corekraft/kore/issues/7346)
* **agent-runtime:** the pod manifest adds one container for each named service ([#8383](https://github.com/corekraft/kore/issues/8383)) ([ecb617b](https://github.com/corekraft/kore/commit/ecb617b037049c2ee2ace9a423bcb7ecd532628a)), closes [#8297](https://github.com/corekraft/kore/issues/8297)
* **agent-runtime:** the pool Job makes the actor identity CA and its certificate in one Secret, off ([#8649](https://github.com/corekraft/kore/issues/8649)) ([a61c0a0](https://github.com/corekraft/kore/commit/a61c0a014edc7a7104b503351ea5dbe22f30d052)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** the ports to Lanes, Identity and Secrets, each with a stand-in ([#8362](https://github.com/corekraft/kore/issues/8362)) ([bf097e5](https://github.com/corekraft/kore/commit/bf097e5adfda23cd08f7bb58019d951a06e67add)), closes [#8342](https://github.com/corekraft/kore/issues/8342)
* **agent-runtime:** the proxy reads a secret for one worker only while its binding permits it ([#8374](https://github.com/corekraft/kore/issues/8374)) ([d122087](https://github.com/corekraft/kore/commit/d122087a8621470edca8f2a2996336a199b4260d)), closes [#8352](https://github.com/corekraft/kore/issues/8352)
* **agent-runtime:** the relay types into Claude Code only when its input line waits and is empty ([#8634](https://github.com/corekraft/kore/issues/8634)) ([114f1b5](https://github.com/corekraft/kore/commit/114f1b57941a57620249f75c031f093292a80de0)), closes [#8519](https://github.com/corekraft/kore/issues/8519)
* **agent-runtime:** the release mirrors each image of agent substrate ([#8807](https://github.com/corekraft/kore/issues/8807)) ([d2af009](https://github.com/corekraft/kore/commit/d2af009ea3fdcda1719bfa54c0cbff66998f5ab1)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** the router channel opens a terminal websocket to an actor ([#8445](https://github.com/corekraft/kore/issues/8445)) ([f6addb8](https://github.com/corekraft/kore/commit/f6addb82cda715ed00cb2674747b46db957da3d1)), closes [#7361](https://github.com/corekraft/kore/issues/7361)
* **agent-runtime:** the service asks Flagger for its flag when an address is set ([#8402](https://github.com/corekraft/kore/issues/8402)) ([29c9a69](https://github.com/corekraft/kore/commit/29c9a694efd2566d266bb61799a9eba45887345a)), closes [#7369](https://github.com/corekraft/kore/issues/7369)
* **agent-runtime:** the service calls only the listed GitHub hosts and follows no redirect ([#8966](https://github.com/corekraft/kore/issues/8966)) ([5be30de](https://github.com/corekraft/kore/commit/5be30deb365e3cc10d6d10292babd5bd68f7343f)), closes [#8924](https://github.com/corekraft/kore/issues/8924)
* **agent-runtime:** the service of kore-nonprod reaches GitHub only in its address ranges ([#8892](https://github.com/corekraft/kore/issues/8892)) ([21c3bf9](https://github.com/corekraft/kore/commit/21c3bf94537eea63578b6160db93578e2220c4f6)), closes [#8506](https://github.com/corekraft/kore/issues/8506)
* **agent-runtime:** the service reads the flags of its environment from a declared file ([#9035](https://github.com/corekraft/kore/issues/9035)) ([93f4190](https://github.com/corekraft/kore/commit/93f41901eff4f1e5623ac682a8158d1ab9eb2572)), closes [#7369](https://github.com/corekraft/kore/issues/7369)
* **agent-runtime:** the service reads the named person at start and says whether it is set ([#9000](https://github.com/corekraft/kore/issues/9000)) ([e3ee63b](https://github.com/corekraft/kore/commit/e3ee63b6423072f26b76d0f33334beb16202ac4d)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** the service refuses each command of an agent client in a marked agent sandbox ([#8572](https://github.com/corekraft/kore/issues/8572)) ([05a9fd1](https://github.com/corekraft/kore/commit/05a9fd12304a1e1ef95b8da8c0a75df566c9b145)), closes [#8478](https://github.com/corekraft/kore/issues/8478)
* **agent-runtime:** the service refuses to start on a missing or unsafe Substrate setting ([#9003](https://github.com/corekraft/kore/issues/9003)) ([539b823](https://github.com/corekraft/kore/commit/539b823962104fed3c8f9b1eb153f8f96acab32c)), closes [#8562](https://github.com/corekraft/kore/issues/8562)
* **agent-runtime:** the service refuses to suspend an agent sandbox that is marked for sign-in ([#8556](https://github.com/corekraft/kore/issues/8556)) ([237ec2e](https://github.com/corekraft/kore/commit/237ec2e9b1391c126e40b1f9f80049e06b78bfb3))
* **agent-runtime:** the service refuses to suspend an agent sandbox unless suspend is turned on ([#8583](https://github.com/corekraft/kore/issues/8583)) ([452a4dc](https://github.com/corekraft/kore/commit/452a4dc846827c133b113c93e0cb3528cee3b601)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** the shape a start asks for, the tested preset and the shape refusals ([#8350](https://github.com/corekraft/kore/issues/8350)) ([31e5978](https://github.com/corekraft/kore/commit/31e597851934e4f59a517fd81332855727b5971f)), closes [#8310](https://github.com/corekraft/kore/issues/8310)
* **agent-runtime:** the start call takes a list of services and refuses an unknown name ([#8375](https://github.com/corekraft/kore/issues/8375)) ([44f2109](https://github.com/corekraft/kore/commit/44f210962b70a8a082056c69a57040e94a19588c)), closes [#8296](https://github.com/corekraft/kore/issues/8296)
* **agent-runtime:** the stop call of the API, and the four routes in the OpenAPI file ([#8377](https://github.com/corekraft/kore/issues/8377)) ([4e688c5](https://github.com/corekraft/kore/commit/4e688c57f239472952f586f7f38d96fff4cf2f6a)), closes [#7354](https://github.com/corekraft/kore/issues/7354)
* **agent-runtime:** the Substrate adapter creates, finds, lists and ends an agent sandbox behind the cluster port ([#8399](https://github.com/corekraft/kore/issues/8399)) ([c30e6f8](https://github.com/corekraft/kore/commit/c30e6f8b9cdd8c9ff68f001c24312d81b0966214)), closes [#7361](https://github.com/corekraft/kore/issues/7361)
* **agent-runtime:** the workload chart with a pod-only Role and default-deny sandbox networking ([#8365](https://github.com/corekraft/kore/issues/8365)) ([9ef028b](https://github.com/corekraft/kore/commit/9ef028b45afbcc3996bfee0d40ddb7450e18b07d)), closes [#7367](https://github.com/corekraft/kore/issues/7367)
* **agent-runtime:** wire the service beans and the Kubernetes adapter behind the flag ([#8394](https://github.com/corekraft/kore/issues/8394)) ([4d1125d](https://github.com/corekraft/kore/commit/4d1125d036031f61392d2efe0857a40176818a3a)), closes [#7388](https://github.com/corekraft/kore/issues/7388)
* **app-release:** move the nonprod undercurrent release to the images of 6dd7dab69 ([#8481](https://github.com/corekraft/kore/issues/8481)) ([580008d](https://github.com/corekraft/kore/commit/580008d5d7ba401dcc42ccaa62311b186a7fb90d)), closes [#8291](https://github.com/corekraft/kore/issues/8291) [#8291](https://github.com/corekraft/kore/issues/8291)
* **backup-bucket:** declare the R2 bucket for the Flagger backups ([#8405](https://github.com/corekraft/kore/issues/8405)) ([798bd1c](https://github.com/corekraft/kore/commit/798bd1ca4b2d67a84790a55fe06252ba0bef8f33)), closes [#6149](https://github.com/corekraft/kore/issues/6149) [#3619](https://github.com/corekraft/kore/issues/3619)
* **backup:** send one database to its own bucket with its own credential ([#8413](https://github.com/corekraft/kore/issues/8413)) ([32137c8](https://github.com/corekraft/kore/commit/32137c8cc164dc4635efbf12bb0abd6a22f0f291)), closes [#3619](https://github.com/corekraft/kore/issues/3619)
* **golden-path:** the migration hook also needs backup-request-hook, off by default ([#8764](https://github.com/corekraft/kore/issues/8764)) ([fc5877f](https://github.com/corekraft/kore/commit/fc5877f2510316d982b7b942587acc88b6cd31b7)), closes [#6474](https://github.com/corekraft/kore/issues/6474)
* **guard:** refuse pkill, killall and a kill fed by a process search ([#8587](https://github.com/corekraft/kore/issues/8587)) ([133c80d](https://github.com/corekraft/kore/commit/133c80de62f9ba8f45338a23bc2b1f637cdd364a)), closes [#3795](https://github.com/corekraft/kore/issues/3795)
* **harness:** harness bundle build builds the merge base's harness in a scratch checkout ([#8972](https://github.com/corekraft/kore/issues/8972)) ([e981644](https://github.com/corekraft/kore/commit/e981644066a97b3e96b59a14dc481c2afeb1d5e5)), closes [#8923](https://github.com/corekraft/kore/issues/8923)
* **host-node:** fstrim runs every four hours on kore-agent-runner, on the root filesystem at low priority, behind a flag ([#8835](https://github.com/corekraft/kore/issues/8835)) ([e1d9ad5](https://github.com/corekraft/kore/commit/e1d9ad513f54f7702bcbc5fa556cff46474fa855)), closes [#8826](https://github.com/corekraft/kore/issues/8826)
* **host-node:** put the node role in the epyc play, off, and add its k3s installer task ([#8371](https://github.com/corekraft/kore/issues/8371)) ([681541d](https://github.com/corekraft/kore/commit/681541d40146718793cf9c2c355f475fc0e9139a)), closes [#7380](https://github.com/corekraft/kore/issues/7380)
* **host-node:** the agent sandbox node role, its k3s agent config and one firewall rule, all off by default ([#8364](https://github.com/corekraft/kore/issues/8364)) ([523dd8c](https://github.com/corekraft/kore/commit/523dd8c2d0d4f019c6e6c182ac72771120b8da95)), closes [#7374](https://github.com/corekraft/kore/issues/7374)
* **host-node:** the Kata RuntimeClass objects as a platform component behind a flag that is off ([#8367](https://github.com/corekraft/kore/issues/8367)) ([a35847f](https://github.com/corekraft/kore/commit/a35847f4e7d1bb3eff129e0e83f99df63a7968a1)), closes [#8330](https://github.com/corekraft/kore/issues/8330)
* **hosts:** hold the k3s maintenance window in the kore-prod and kore-nonprod play, confirmed ([#8598](https://github.com/corekraft/kore/issues/8598)) ([0855725](https://github.com/corekraft/kore/commit/0855725b6f0f3769de865e2bdf50991c9b54743d)), closes [#1500](https://github.com/corekraft/kore/issues/1500)
* **identity:** Grants finds a worker identity by sandbox id, and a test-only launcher serves it ([#8439](https://github.com/corekraft/kore/issues/8439)) ([6924f2b](https://github.com/corekraft/kore/commit/6924f2bf13403e7f11e78a5c6b0cfadd85f8d3df)), closes [#8392](https://github.com/corekraft/kore/issues/8392)
* **identity:** Grants issues and revokes a worker identity behind a flag that is off ([#8370](https://github.com/corekraft/kore/issues/8370)) ([37a50cf](https://github.com/corekraft/kore/commit/37a50cf1e83fbc68e3a20fed2c37d6a08eb828eb)), closes [#8337](https://github.com/corekraft/kore/issues/8337)
* **identity:** the credential provider decides one fetch for one actor, in a new app that starts nothing ([#8406](https://github.com/corekraft/kore/issues/8406)) ([3bb3de4](https://github.com/corekraft/kore/commit/3bb3de4f029fbaf56d3bdd9238cdcf0a1535fded)), closes [#8389](https://github.com/corekraft/kore/issues/8389)
* **identity:** the credential provider reads a worker identity from Grants, with its settings ([#8412](https://github.com/corekraft/kore/issues/8412)) ([6535cb7](https://github.com/corekraft/kore/commit/6535cb74c49f1dcde6935858e709b6b87c9b8f9c)), closes [#8390](https://github.com/corekraft/kore/issues/8390)
* **identity:** the credential provider reads a worker secret from OpenBao over its own login ([#8431](https://github.com/corekraft/kore/issues/8431)) ([962d1e2](https://github.com/corekraft/kore/commit/962d1e2a0b4fb8470fd5cce65ceebc5c187bfbf9)), closes [#8391](https://github.com/corekraft/kore/issues/8391)
* **identity:** the kore-terminal client gives a person a token for agent-runtime, off ([#8720](https://github.com/corekraft/kore/issues/8720)) ([bf8e123](https://github.com/corekraft/kore/commit/bf8e1238bb5811d0c81990d8cbad3c3fde3b2548)), closes [#8563](https://github.com/corekraft/kore/issues/8563)
* **images:** the cluster trusts a newer image workflow in place of one that nothing used ([#8929](https://github.com/corekraft/kore/issues/8929)) ([7f90d85](https://github.com/corekraft/kore/commit/7f90d85da6a80874b9dab44e9dec4b89e74fce55)), closes [#8693](https://github.com/corekraft/kore/issues/8693)
* **images:** the cluster trusts the image workflow of the landing that scans each public image ([#8804](https://github.com/corekraft/kore/issues/8804)) ([d438a00](https://github.com/corekraft/kore/commit/d438a00eeae8cb9398f840251fdc1e7fc03e8e43)), closes [#8693](https://github.com/corekraft/kore/issues/8693)
* **judge:** read the flags an app declares off in prod at the merge base ([#8651](https://github.com/corekraft/kore/issues/8651)) ([9d2d45c](https://github.com/corekraft/kore/commit/9d2d45ca9777407fc01edc13d296965d43c090ea)), closes [#6005](https://github.com/corekraft/kore/issues/6005)
* **kore:** a database backup can use the path of its service ([#8411](https://github.com/corekraft/kore/issues/8411)) ([7a73302](https://github.com/corekraft/kore/commit/7a73302b53d244ac884837f2bc42fd9bad0de649)), closes [#3619](https://github.com/corekraft/kore/issues/3619)
* **kore:** turn the observability-record-filter flag on in prod ([#8404](https://github.com/corekraft/kore/issues/8404)) ([fa312a9](https://github.com/corekraft/kore/commit/fa312a95a2e3cde508a5b412baf31bc4b549cb24)), closes [#7656](https://github.com/corekraft/kore/issues/7656)
* **lanes:** make the Lanes service ready for its image, with images.json, a version and the health paths ([#8458](https://github.com/corekraft/kore/issues/8458)) ([5ad30ee](https://github.com/corekraft/kore/commit/5ad30ee0f5013dd4b564db1126091e2718fa7b66))
* **lanes:** one pure function gives the size, the colour band and the second sign of a dot ([#8448](https://github.com/corekraft/kore/issues/8448)) ([5d6d504](https://github.com/corekraft/kore/commit/5d6d5047dbd5b999d0d0daa43693422a70fc0e27))
* **lanes:** the admission ledger picks the next waiter by product weight ([#8381](https://github.com/corekraft/kore/issues/8381)) ([775ece4](https://github.com/corekraft/kore/commit/775ece49a53c45392aaf0adf4ac6f9d869e4ea73)), closes [#8315](https://github.com/corekraft/kore/issues/8315)
* **lanes:** the admission routes of a sandbox shape, behind the weights flag ([#8369](https://github.com/corekraft/kore/issues/8369)) ([0302fde](https://github.com/corekraft/kore/commit/0302fde62733f9b0f06761f0e03c9219dbe04080))
* **lanes:** the body of the lane subject, its port with a fake and its schema ([#8468](https://github.com/corekraft/kore/issues/8468)) ([d45081f](https://github.com/corekraft/kore/commit/d45081f3c4b9213169dfff55280f8ab2e77c721f))
* **lanes:** the contract file of the admission of a sandbox shape ([#8355](https://github.com/corekraft/kore/issues/8355)) ([8d0ca35](https://github.com/corekraft/kore/commit/8d0ca356909ca5519a1a7ede2b7d15f39a1dfbaf)), closes [#8338](https://github.com/corekraft/kore/issues/8338)
* **lanes:** the ledger that admits a sandbox shape: start now or wait ([#8360](https://github.com/corekraft/kore/issues/8360)) ([55cdab4](https://github.com/corekraft/kore/commit/55cdab40fdd13ae285822f52774bb66a5e677155)), closes [#8339](https://github.com/corekraft/kore/issues/8339)
* **lanes:** the read model of the line of a product, with its five stations ([#8455](https://github.com/corekraft/kore/issues/8455)) ([ed1f1f1](https://github.com/corekraft/kore/commit/ed1f1f17833bb677087f55f2150478e5c98267c8))
* **secrets:** the credential provider's OpenTofu stack holds one read-only policy and one Kubernetes-auth role ([#8423](https://github.com/corekraft/kore/issues/8423)) ([822a760](https://github.com/corekraft/kore/commit/822a76068ec8591976bb2d9840872c5fc3433292)), closes [#8388](https://github.com/corekraft/kore/issues/8388)
* **secrets:** the credential provider's stack refuses a target that is not kore-nonprod, and an empty suborg list revokes every suborg ([#8428](https://github.com/corekraft/kore/issues/8428)) ([92dcedb](https://github.com/corekraft/kore/commit/92dcedb95a0337f9fc903bfa4a2bff2705a7cd99)), closes [#8427](https://github.com/corekraft/kore/issues/8427)
* **undercurrent:** add the closed list of subject kinds and refuse an unknown kind ([#8472](https://github.com/corekraft/kore/issues/8472)) ([0f3ab78](https://github.com/corekraft/kore/commit/0f3ab783782e6f4eb854c0f23463847854c0414b)), closes [#6789](https://github.com/corekraft/kore/issues/6789)
* **undercurrent:** the agent registration schema with fixtures ([#8633](https://github.com/corekraft/kore/issues/8633)) ([67eb38b](https://github.com/corekraft/kore/commit/67eb38bbfc1a534ccc7b1f6ba9ebf568f375b2a9)), closes [#6803](https://github.com/corekraft/kore/issues/6803)
* **undercurrent:** the agent state rule with one fixture for each of the six states ([#8484](https://github.com/corekraft/kore/issues/8484)) ([2ad868a](https://github.com/corekraft/kore/commit/2ad868a2262c6a6471f6233d3b870985f6c770f3)), closes [#6804](https://github.com/corekraft/kore/issues/6804)
* **undercurrent:** the BFF checks a lane subject and names each refusal, with its decision record ([#8550](https://github.com/corekraft/kore/issues/8550)) ([bc13cad](https://github.com/corekraft/kore/commit/bc13cad5b28768563b14a6d6e8f4f7c2cd92585a)), closes [#7530](https://github.com/corekraft/kore/issues/7530)
* **undercurrent:** the closed list of subject kinds gains product, domain and capability ([#8613](https://github.com/corekraft/kore/issues/8613)) ([7121a92](https://github.com/corekraft/kore/commit/7121a92d4f6ae171a613c61d1424dd99cd1b615e)), closes [#7277](https://github.com/corekraft/kore/issues/7277)
* **undercurrent:** the promised report time and the grey rule as a pure rule with fixtures ([#8475](https://github.com/corekraft/kore/issues/8475)) ([32f517a](https://github.com/corekraft/kore/commit/32f517ab9717c40a99da3aea36e628680bf412ee)), closes [#6790](https://github.com/corekraft/kore/issues/6790)
* **undercurrent:** the snapshot schema takes an optional lane subject part ([#8461](https://github.com/corekraft/kore/issues/8461)) ([a4da4b0](https://github.com/corekraft/kore/commit/a4da4b0efc9beec1285adb32832a8dc2c7109d87)), closes [#7530](https://github.com/corekraft/kore/issues/7530)
* **undercurrent:** the spend record, the pinned price table and the projection rule with fixtures ([#8537](https://github.com/corekraft/kore/issues/8537)) ([564911e](https://github.com/corekraft/kore/commit/564911e120780db3ac6b6de8b6c168a1d0996a55)), closes [#6818](https://github.com/corekraft/kore/issues/6818)
* **undercurrent:** the top line shows the age of the full run, and the factory record takes the completion times of both runs ([#8442](https://github.com/corekraft/kore/issues/8442)) ([6dd7dab](https://github.com/corekraft/kore/commit/6dd7dab69d44513892f93c5ea362c902dc48f1a6)), closes [#8291](https://github.com/corekraft/kore/issues/8291)
* **vps:** give kore-nonprod a second disk of 30 GiB for the state of Agent Substrate actors ([#8806](https://github.com/corekraft/kore/issues/8806)) ([ed65b65](https://github.com/corekraft/kore/commit/ed65b65d626862950f39839445a7c652180c6790)), closes [#8479](https://github.com/corekraft/kore/issues/8479)


### Bug fixes

* **agent-runtime:** harden the terminal relay of the sandbox image with limits, frame checks and a start command ([#8490](https://github.com/corekraft/kore/issues/8490)) ([c5687c8](https://github.com/corekraft/kore/commit/c5687c884fcfe1dfb062076ff3bb8a4596a35dcc)), closes [#8424](https://github.com/corekraft/kore/issues/8424)
* **agent-runtime:** no setting stretches the end times of a marked agent sandbox ([#9009](https://github.com/corekraft/kore/issues/9009)) ([d0efbda](https://github.com/corekraft/kore/commit/d0efbda1baec667951cae5467ce443e5b8f3e585)), closes [#8493](https://github.com/corekraft/kore/issues/8493)
* **agent-runtime:** replace the pod before a new one starts, refuse unsafe egress ranges, and record the two exceptions ([#8616](https://github.com/corekraft/kore/issues/8616)) ([3385498](https://github.com/corekraft/kore/commit/3385498fab6fe1228520cecd51641a5ba5545050)), closes [#8506](https://github.com/corekraft/kore/issues/8506)
* **agent-runtime:** the image of the service holds the licence files of kubectl-ate ([#9007](https://github.com/corekraft/kore/issues/9007)) ([ff6aa70](https://github.com/corekraft/kore/commit/ff6aa7003d40c584ad0999f5f106bfddce62493a)), closes [#8561](https://github.com/corekraft/kore/issues/8561)
* **agent-runtime:** the installer connects directly and reads no proxy setting ([#9008](https://github.com/corekraft/kore/issues/9008)) ([2e4e2b2](https://github.com/corekraft/kore/commit/2e4e2b29c993f03cca700c5feab5280e422a03cb)), closes [#8474](https://github.com/corekraft/kore/issues/8474)
* **agent-runtime:** the service image holds the pinned kubectl-ate that the Substrate adapter runs ([#8691](https://github.com/corekraft/kore/issues/8691)) ([9bb3200](https://github.com/corekraft/kore/commit/9bb3200ca3970d06d7727e24ba9d4728feb8f1d7)), closes [#8561](https://github.com/corekraft/kore/issues/8561)
* **agent-runtime:** the Substrate adapter keeps its records through a restart ([#8523](https://github.com/corekraft/kore/issues/8523)) ([ea39846](https://github.com/corekraft/kore/commit/ea39846ed717a069f377dbe3b7a2a59e4a3dc536))
* **agent-runtime:** the terminal channel checks the accept, closes on interrupt, and bounds its idle time and sessions ([#8487](https://github.com/corekraft/kore/issues/8487)) ([2915683](https://github.com/corekraft/kore/commit/291568322bedb73ffa5ad80cdd99a4403ff3a2bb)), closes [#7361](https://github.com/corekraft/kore/issues/7361)
* **ci:** cache the Gradle downloads of the Undercurrent job ([#8932](https://github.com/corekraft/kore/issues/8932)) ([fc7e274](https://github.com/corekraft/kore/commit/fc7e27462dac6502ec3987ce8b1b392d0543fb52))
* **ci:** cut the full run's clone back to the shallow depth after the merge ([#8683](https://github.com/corekraft/kore/issues/8683)) ([5a22b80](https://github.com/corekraft/kore/commit/5a22b80574df29ddd87b1099929169e2d21b5c5a)), closes [#8675](https://github.com/corekraft/kore/issues/8675)
* **ci:** keep each commit's pending release-please and guard job ([#8703](https://github.com/corekraft/kore/issues/8703)) ([7765f57](https://github.com/corekraft/kore/commit/7765f57c1ea5236849959156d074309225e48c88)), closes [#8620](https://github.com/corekraft/kore/issues/8620)
* **config:** fetch the full history of the pinned commits in a shallow clone ([#8665](https://github.com/corekraft/kore/issues/8665)) ([d123231](https://github.com/corekraft/kore/commit/d123231f5cab12c8b5742a4edcc6100732a384c5)), closes [#8291](https://github.com/corekraft/kore/issues/8291)
* **data-protection:** give each backup target a credential Secret of its own ([#8430](https://github.com/corekraft/kore/issues/8430)) ([ab59226](https://github.com/corekraft/kore/commit/ab59226763a4ebb7e9c732957dd132e6331c5359)), closes [#8419](https://github.com/corekraft/kore/issues/8419)
* **data-protection:** refuse a backup key Secret that is named like a password copy ([#8436](https://github.com/corekraft/kore/issues/8436)) ([a7ae086](https://github.com/corekraft/kore/commit/a7ae086a9900d6479317a8a43c4df211f42edff3)), closes [#8419](https://github.com/corekraft/kore/issues/8419)
* **flags:** stop the default on silence in local until marker-known-authors is on ([#8971](https://github.com/corekraft/kore/issues/8971)) ([0e5002c](https://github.com/corekraft/kore/commit/0e5002c3a2b55a5c0e921326ad14d0da55a5bb0c)), closes [#8967](https://github.com/corekraft/kore/issues/8967)
* **harness:** let the Terminals contract check the optional createdMs of a terminal ([#8822](https://github.com/corekraft/kore/issues/8822)) ([dbf9960](https://github.com/corekraft/kore/commit/dbf99607afe6f094ca96eaa37c4221eebb16947e))
* **harness:** the merge guard judges the command by its name in each form ([#8772](https://github.com/corekraft/kore/issues/8772)) ([2f0fc01](https://github.com/corekraft/kore/commit/2f0fc017d113d8cbfeffc272bc0f0cfd991e6dee))
* **harness:** the owner-items read asks gh by owner label, so more than 1000 open issues hide no item ([#8999](https://github.com/corekraft/kore/issues/8999)) ([e122f3d](https://github.com/corekraft/kore/commit/e122f3d13a1f9a28345ed4aaf6234832c7c2e4ba)), closes [#8176](https://github.com/corekraft/kore/issues/8176)
* **harness:** the rollout chart list names the agent sandbox runtime classes chart ([#8385](https://github.com/corekraft/kore/issues/8385)) ([90a3dc7](https://github.com/corekraft/kore/commit/90a3dc7f5ebedda1d352bf64a1e2248e4d7881c9)), closes [#8330](https://github.com/corekraft/kore/issues/8330)
* **harness:** the secret scan runs offline ([#8926](https://github.com/corekraft/kore/issues/8926)) ([8d32b1d](https://github.com/corekraft/kore/commit/8d32b1d15149be19c289e00de3e8ce857ab7ad55))
* **images:** a local JDBC address without parameters is no finding ([#8878](https://github.com/corekraft/kore/issues/8878)) ([7004ac1](https://github.com/corekraft/kore/commit/7004ac19c1838f2f3d9bdfc85202f900b8a6c9c5)), closes [#8693](https://github.com/corekraft/kore/issues/8693) [#8693](https://github.com/corekraft/kore/issues/8693)
* **secrets:** check each provider version inside its required_providers block ([#8734](https://github.com/corekraft/kore/issues/8734)) ([5d042a0](https://github.com/corekraft/kore/commit/5d042a025bf69be1e71dda45189a8df18fc54d85)), closes [#6265](https://github.com/corekraft/kore/issues/6265)
* **telemetry:** give Grafana and Prometheus their query data, off by default ([#8437](https://github.com/corekraft/kore/issues/8437)) ([c375d84](https://github.com/corekraft/kore/commit/c375d8467b2bed2f9fe1f717e5f77fd2cf3a1aa7))
* **undercurrent:** a refused title holds its number in the cockpit record ([#8953](https://github.com/corekraft/kore/issues/8953)) ([0f8bdb8](https://github.com/corekraft/kore/commit/0f8bdb84875560fe40a3604735a8e289403afd3b))
* **undercurrent:** read CSS values by string match in the two frontend tests ([#8540](https://github.com/corekraft/kore/issues/8540)) ([4edf7d8](https://github.com/corekraft/kore/commit/4edf7d81b390d5c88cff8d1215076eb7646f4b4a)), closes [#7025](https://github.com/corekraft/kore/issues/7025)


### Refactoring

* **harness:** one list names the definitions that a bundle must not see change ([#9018](https://github.com/corekraft/kore/issues/9018)) ([5e9193e](https://github.com/corekraft/kore/commit/5e9193e37e44ca24acb86639c9d552db8af591f8)), closes [#8923](https://github.com/corekraft/kore/issues/8923)
* **host-node:** remove the agent sandbox node role, its entry and its specs ([#8452](https://github.com/corekraft/kore/issues/8452)) ([fc11b32](https://github.com/corekraft/kore/commit/fc11b329acb6597d93cdd18f9c19756fd34e5ea0)), closes [#7361](https://github.com/corekraft/kore/issues/7361)
* **lanes:** one REST client for the classes that read GitHub ([#8471](https://github.com/corekraft/kore/issues/8471)) ([0596c4e](https://github.com/corekraft/kore/commit/0596c4e1bcb8916db0e14dda876c6b3b461f0bff))


### Documentation

* **agent-runtime:** a start with no size gets 4 vCPU and 4 GiB with 1224Mi of overhead ([#8353](https://github.com/corekraft/kore/issues/8353)) ([f55cefd](https://github.com/corekraft/kore/commit/f55cefd671577c8c2207857ef7a0afe4b68959cd)), closes [#7318](https://github.com/corekraft/kore/issues/7318)
* **agent-runtime:** add four secrets-store exception records, for the runner age key and three agent-runtime keys ([#8602](https://github.com/corekraft/kore/issues/8602)) ([f8b9fe6](https://github.com/corekraft/kore/commit/f8b9fe6b78ee076e8d616babc55638627565271a)), closes [#7802](https://github.com/corekraft/kore/issues/7802) [#8479](https://github.com/corekraft/kore/issues/8479) [#8519](https://github.com/corekraft/kore/issues/8519)
* **agent-runtime:** adopt Agent Substrate and stay the one API in front of it ([#8387](https://github.com/corekraft/kore/issues/8387)) ([9e20870](https://github.com/corekraft/kore/commit/9e20870c041f101470574e38bdd1571a2e510269)), closes [#8320](https://github.com/corekraft/kore/issues/8320)
* **agent-runtime:** record that the relay types only when hc and the screen both allow it ([#8789](https://github.com/corekraft/kore/issues/8789)) ([23484f6](https://github.com/corekraft/kore/commit/23484f663b817a37b9f7acda618eb5ef6e13d456)), closes [#8519](https://github.com/corekraft/kore/issues/8519)
* **agent-runtime:** record the one exception for the owner's Claude sign-in inside an agent sandbox ([#8498](https://github.com/corekraft/kore/issues/8498)) ([71beb7a](https://github.com/corekraft/kore/commit/71beb7a8e96bd25de68abff541593c86f292067c)), closes [#8477](https://github.com/corekraft/kore/issues/8477)
* **agent-runtime:** record why the terminal command is a Python program ([#8808](https://github.com/corekraft/kore/issues/8808)) ([751cf37](https://github.com/corekraft/kore/commit/751cf372ae592497c3b35aa11da999a4447c34b2)), closes [#8564](https://github.com/corekraft/kore/issues/8564)
* **agent-runtime:** state that the egress gateway gets only the certificate of the actor identity CA ([#8648](https://github.com/corekraft/kore/issues/8648)) ([80c390a](https://github.com/corekraft/kore/commit/80c390ace213f268158b1e9d0d706dca3107bcea)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** the object store keys record holds a closed and an open store entry ([#8660](https://github.com/corekraft/kore/issues/8660)) ([17258d0](https://github.com/corekraft/kore/commit/17258d02f67c5c829b6adb43c1eafbb7f10cddea)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **agent-runtime:** the store key exception also covers one throwaway local proof cluster ([#8673](https://github.com/corekraft/kore/issues/8673)) ([7fbf409](https://github.com/corekraft/kore/commit/7fbf409002f310a51cc8fd81dbf1d177cb6dc77a)), closes [#8479](https://github.com/corekraft/kore/issues/8479)
* **data-protection:** the backup watcher proves a run by the Job uid ([#8640](https://github.com/corekraft/kore/issues/8640)) ([082c895](https://github.com/corekraft/kore/commit/082c8950765156221a9a92382617751d83ad6bfb)), closes [#8635](https://github.com/corekraft/kore/issues/8635)
* **factory:** add the PRODUCT.md files of Undercurrent and Flagger ([#8629](https://github.com/corekraft/kore/issues/8629)) ([8f91be8](https://github.com/corekraft/kore/commit/8f91be8ba4bedf0de60c6f2685e237850579da5d)), closes [#7245](https://github.com/corekraft/kore/issues/7245)
* **factory:** turn the section Not yet a capability into entries for Undercurrent ([#8630](https://github.com/corekraft/kore/issues/8630)) ([53a294e](https://github.com/corekraft/kore/commit/53a294ea10fedaea2f44c0c8578b8f8822e79ccd)), closes [#7243](https://github.com/corekraft/kore/issues/7243)
* **ideas:** record the nonprod proof of observability-record-filter ([#8418](https://github.com/corekraft/kore/issues/8418)) ([0450e3a](https://github.com/corekraft/kore/commit/0450e3ae5699a9a7f7577fc049580487f1c4fc55))
* **identity:** defer the two Step 6 items of the Access and Grants Plan until the SPIRE server decision ([#8518](https://github.com/corekraft/kore/issues/8518)) ([35d41b7](https://github.com/corekraft/kore/commit/35d41b752f30dc28344ad65850e34890da13b755)), closes [#7872](https://github.com/corekraft/kore/issues/7872)
* **identity:** research an access model for people outside the organization, and recommend measuring further ([#8524](https://github.com/corekraft/kore/issues/8524)) ([bded3f3](https://github.com/corekraft/kore/commit/bded3f320b41aed4a2df97a3db2be0c5db3aa607)), closes [#5478](https://github.com/corekraft/kore/issues/5478)
* **identity:** research whether the gateway can carry the user identity, and recommend measuring further ([#8522](https://github.com/corekraft/kore/issues/8522)) ([03b80e5](https://github.com/corekraft/kore/commit/03b80e53c77480703353901453b21c0e14cd1e59)), closes [#5443](https://github.com/corekraft/kore/issues/5443)
* **identity:** the record and the OpenAPI contract of the worker identity ([#8356](https://github.com/corekraft/kore/issues/8356)) ([19bb167](https://github.com/corekraft/kore/commit/19bb1679fb9e298572f0ac7023188703e1e2558a)), closes [#8336](https://github.com/corekraft/kore/issues/8336)
* **secrets:** the contract of the credential that the token proxy reads for one worker ([#8346](https://github.com/corekraft/kore/issues/8346)) ([5e2d5e6](https://github.com/corekraft/kore/commit/5e2d5e6611de10869cc44144e2bb6e2bb92e458c)), closes [#8335](https://github.com/corekraft/kore/issues/8335)
* **secrets:** the contract's store read says the store adapter must make the store path, and its open point names the settings ([#8433](https://github.com/corekraft/kore/issues/8433)) ([8cb47c1](https://github.com/corekraft/kore/commit/8cb47c1f4a7b82ec0748f02c85e06d213d9aab27)), closes [#8388](https://github.com/corekraft/kore/issues/8388)
* **secrets:** the worker credential contract names the credential provider as its reader ([#8425](https://github.com/corekraft/kore/issues/8425)) ([e17d76c](https://github.com/corekraft/kore/commit/e17d76c53b3f11a9f4412d7404291940e9ce888d)), closes [#8388](https://github.com/corekraft/kore/issues/8388) [#8388](https://github.com/corekraft/kore/issues/8388)

## [0.84.0](https://github.com/corekraft/kore/compare/v0.83.0...v0.84.0) (2026-12-22)


### Features

* **agent-runtime:** a spike lever lets Dragonball give freed guest memory back ([#8245](https://github.com/corekraft/kore/issues/8245)) ([a3ae6ea](https://github.com/corekraft/kore/commit/a3ae6ea0cb23dff731cd782d18695eea1370abfa)), closes [#7335](https://github.com/corekraft/kore/issues/7335)
* **agent-runtime:** a spike option raises the pod limit of the kubelet ([#8268](https://github.com/corekraft/kore/issues/8268)) ([976e5c3](https://github.com/corekraft/kore/commit/976e5c3ea5671193b55ae70ee789d99eb18a3681)), closes [#7335](https://github.com/corekraft/kore/issues/7335)
* **agent-runtime:** install the pinned uidmap on the spike host behind a role flag ([#8267](https://github.com/corekraft/kore/issues/8267)) ([3439848](https://github.com/corekraft/kore/commit/34398480ec3ea3cdf59f7f7f00de1e5030ddce9d)), closes [#7335](https://github.com/corekraft/kore/issues/7335)
* **agent-runtime:** the image agent-writer holds the tools of a lane writer, so that a sandbox writer starts without the four minutes of setup ([#8147](https://github.com/corekraft/kore/issues/8147)) ([dae3d8a](https://github.com/corekraft/kore/commit/dae3d8af79e63a28abd71c66a3ffaf81f46a7cc3))
* **agent-runtime:** the runtime never sends more than 60000 bytes in one exec stdin ([#8285](https://github.com/corekraft/kore/issues/8285)) ([845bf46](https://github.com/corekraft/kore/commit/845bf46e6af92c8acd704d6cc6dcaa8ff9ce8a50)), closes [#8118](https://github.com/corekraft/kore/issues/8118)
* **app-release:** move the nonprod undercurrent release to the images of afed2c928 ([#8277](https://github.com/corekraft/kore/issues/8277)) ([875678c](https://github.com/corekraft/kore/commit/875678c7b5a523c79cf085dc413cf9a8313e3ea0)), closes [#8239](https://github.com/corekraft/kore/issues/8239)
* **app-release:** move the nonprod undercurrent release to the Kore-built images of 06dc9604 ([#8202](https://github.com/corekraft/kore/issues/8202)) ([81a463d](https://github.com/corekraft/kore/commit/81a463ddb4ed9762692295464077482a0418ecf0)), closes [#8179](https://github.com/corekraft/kore/issues/8179)
* **app-release:** move the nonprod undercurrent release to the Kore-built images of 34222de58 ([#8207](https://github.com/corekraft/kore/issues/8207)) ([56d1375](https://github.com/corekraft/kore/commit/56d1375888806247b04d2d9faef2df0e49c30905)), closes [#8179](https://github.com/corekraft/kore/issues/8179)
* **app-release:** move the nonprod undercurrent release to the Kore-built images of 5faaab604 ([#8215](https://github.com/corekraft/kore/issues/8215)) ([6fef907](https://github.com/corekraft/kore/commit/6fef907ced9ecd5538b9a218c3929ba22606af7e)), closes [#8179](https://github.com/corekraft/kore/issues/8179)
* **cockpit:** a dispatch workflow posts a factory record to the ingest API with its OIDC token ([#8200](https://github.com/corekraft/kore/issues/8200)) ([34222de](https://github.com/corekraft/kore/commit/34222de58130fda06caddb545ad59e71c4ae40d4)), closes [#8151](https://github.com/corekraft/kore/issues/8151)
* **cockpit:** add the dry run of harness cockpit factory-publish ([#8282](https://github.com/corekraft/kore/issues/8282)) ([a7b9a88](https://github.com/corekraft/kore/commit/a7b9a885592813796ed91dbaafa94468e06d6ea1)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** add the harness cockpit lane-publish command ([#8255](https://github.com/corekraft/kore/issues/8255)) ([750d235](https://github.com/corekraft/kore/commit/750d235a0a313e8a77367affd5926574ca7f0120)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** build the factory record from its parts ([#8278](https://github.com/corekraft/kore/issues/8278)) ([92e7cb1](https://github.com/corekraft/kore/commit/92e7cb10b02276399e48c4f8ead38753b27ea66d)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** build the record of the lane undercurrent from its Cockpit section ([#8219](https://github.com/corekraft/kore/issues/8219)) ([2d5f98a](https://github.com/corekraft/kore/commit/2d5f98aeef8607850a59e9b80255bf7468f9f68a)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** check the factory record before it can leave the host ([#8280](https://github.com/corekraft/kore/issues/8280)) ([dd50f43](https://github.com/corekraft/kore/commit/dd50f43a6df5e499eb257adc11b93421fd833793)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** count the terminals that a Writer line names as writers ([#8261](https://github.com/corekraft/kore/issues/8261)) ([13c835f](https://github.com/corekraft/kore/commit/13c835ff8b4fab3d42306df1369fcf6856e6ecbc)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** dispatch the lane record only when its flag is on ([#8227](https://github.com/corekraft/kore/issues/8227)) ([fbcd984](https://github.com/corekraft/kore/commit/fbcd984f639946b0795a3c931b793f234095469f)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** guard the lane post with the flag on main, a host lock and wider redaction ([#8232](https://github.com/corekraft/kore/issues/8232)) ([64bae6c](https://github.com/corekraft/kore/commit/64bae6c824939bacd18ca9e2cd839fa1acc6917d)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** post the factory record with the rules of the lane post ([#8286](https://github.com/corekraft/kore/issues/8286)) ([fa9b1ac](https://github.com/corekraft/kore/commit/fa9b1acba18c0c11fa16a001554988a1148004b7)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** read the lane sources and check the lane record ([#8225](https://github.com/corekraft/kore/issues/8225)) ([e5c88bf](https://github.com/corekraft/kore/commit/e5c88bffcd8fd19ee00c24285f0a19576d286e5d)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** read the parts of the factory record ([#8279](https://github.com/corekraft/kore/issues/8279)) ([5d85e4a](https://github.com/corekraft/kore/commit/5d85e4a48bba7b296f77e5f2d9393c58559bfa09)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** take the factory wait and hosts from public sources only ([#8276](https://github.com/corekraft/kore/issues/8276)) ([28883d6](https://github.com/corekraft/kore/commit/28883d6ed9957e33344a7fee48babe90c1f2836e)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** the factory post reads the snapshot with no session ([#8292](https://github.com/corekraft/kore/issues/8292)) ([45218ba](https://github.com/corekraft/kore/commit/45218ba0704db042e2534c835cda2d545e162fda)), closes [#8239](https://github.com/corekraft/kore/issues/8239)
* **harness:** each role and harness default runs Sonnet 5.6 ([#8183](https://github.com/corekraft/kore/issues/8183)) ([c37fd07](https://github.com/corekraft/kore/commit/c37fd078a865edff67a56655baa26ee075dc0527))
* **harness:** the workflow-permissions guard allows id-token write to the cockpit-factory-post workflow, job post only ([#8174](https://github.com/corekraft/kore/issues/8174)) ([63cbaf8](https://github.com/corekraft/kore/commit/63cbaf8992b5b9dadbcfc671b588714a2a18edc3))
* **kore:** the undercurrent check judges each squash message of its pull request ([#8194](https://github.com/corekraft/kore/issues/8194)) ([6a3bda0](https://github.com/corekraft/kore/commit/6a3bda0ef855bfd0ef1727a7b89742ce260b8fd0))
* **platform:** the vps host layer refuses without --on-host, whatever the host check returns ([#8188](https://github.com/corekraft/kore/issues/8188)) ([cecf727](https://github.com/corekraft/kore/commit/cecf72717cc518c5082115da27f40f45060cc61b))
* **suborgs:** declare the identity rule flag and record its no-identity ranges ([#8229](https://github.com/corekraft/kore/issues/8229)) ([5a82d79](https://github.com/corekraft/kore/commit/5a82d7958091261af76d701e673ee21e19a4c959)), closes [#8223](https://github.com/corekraft/kore/issues/8223)
* **undercurrent:** show a top line of main, environments and release behind the factory flag ([#8244](https://github.com/corekraft/kore/issues/8244)) ([3154979](https://github.com/corekraft/kore/commit/315497900f80c10606315f360e9203ab101b63ba)), closes [#8153](https://github.com/corekraft/kore/issues/8153)
* **undercurrent:** show the wait on the owner and the totals on the top line behind the factory flag ([#8250](https://github.com/corekraft/kore/issues/8250)) ([a7d93ee](https://github.com/corekraft/kore/commit/a7d93ee432fdd2f7d369f64b4cb8efff3c7df747)), closes [#8153](https://github.com/corekraft/kore/issues/8153)
* **undercurrent:** the factory post route stores a factory record from the identity of the factory workflow (cockpit-factory-post.yml) ([#8170](https://github.com/corekraft/kore/issues/8170)) ([79bbb70](https://github.com/corekraft/kore/commit/79bbb70cf18617306280fd11d22accb7135effdb))
* **undercurrent:** the factory record carries the run addresses of main and the top line links them ([#8275](https://github.com/corekraft/kore/issues/8275)) ([afed2c9](https://github.com/corekraft/kore/commit/afed2c9289031dfb8b0b314518ea5f093ba2ceb6)), closes [#8248](https://github.com/corekraft/kore/issues/8248)
* **undercurrent:** the screen shows one row per lane ([#8197](https://github.com/corekraft/kore/issues/8197)) ([8dc51e1](https://github.com/corekraft/kore/commit/8dc51e10c65dccb10e0693c97a269ba60d5e265a))
* **undercurrent:** the snapshot read route returns the factory record ([#8238](https://github.com/corekraft/kore/issues/8238)) ([c25a178](https://github.com/corekraft/kore/commit/c25a17887ed1cdeebc7f37fdb914881b09ee4b98)), closes [#8152](https://github.com/corekraft/kore/issues/8152)
* **undercurrent:** turn undercurrent.cockpit-factory on in nonprod ([#8289](https://github.com/corekraft/kore/issues/8289)) ([080d2e2](https://github.com/corekraft/kore/commit/080d2e2f0b8e338e883615e59c3bc8a6c5e54925)), closes [#8239](https://github.com/corekraft/kore/issues/8239)
* **undercurrent:** turn undercurrent.cockpit-lane-publish on in nonprod ([#8263](https://github.com/corekraft/kore/issues/8263)) ([d899144](https://github.com/corekraft/kore/commit/d899144d328c3616393c1759c339b0e591f88112)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **undercurrent:** turn undercurrent.cockpit-lanes on in nonprod ([#8204](https://github.com/corekraft/kore/issues/8204)) ([a6eb5bc](https://github.com/corekraft/kore/commit/a6eb5bc79b59aecdfa7eb09aee4f8cf162959517)), closes [#8198](https://github.com/corekraft/kore/issues/8198)
* **vps:** activate platform-vps-remote-refusal in vps ([#8230](https://github.com/corekraft/kore/issues/8230)) ([ddfc8c2](https://github.com/corekraft/kore/commit/ddfc8c2fbc8839fa425fc8ef163d7a25fb56ecf9)), closes [#8173](https://github.com/corekraft/kore/issues/8173)
* **vps:** import the agent-writer image by digest only after its signature verifies ([#8235](https://github.com/corekraft/kore/issues/8235)) ([9aa2ff6](https://github.com/corekraft/kore/commit/9aa2ff6dbbd29a5aa11fbef88f60de252ca894e6)), closes [#8157](https://github.com/corekraft/kore/issues/8157)


### Bug fixes

* **cockpit:** read the two environments from a GitHub runner in the factory post ([#8293](https://github.com/corekraft/kore/issues/8293)) ([a3cfce8](https://github.com/corekraft/kore/commit/a3cfce887974c0454dd291a3b8bd187ba1700e6e)), closes [#8288](https://github.com/corekraft/kore/issues/8288)
* **cockpit:** refuse key and value secrets and tailnet addresses, and give each check file its own name ([#8258](https://github.com/corekraft/kore/issues/8258)) ([2250932](https://github.com/corekraft/kore/commit/2250932b6aa12637f87858f238e833e261ec46ef)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **cockpit:** show the last full run of main in the factory record ([#8290](https://github.com/corekraft/kore/issues/8290)) ([1d07904](https://github.com/corekraft/kore/commit/1d079043aa4a13e5872b1579eee2781ab59948ed)), closes [#8287](https://github.com/corekraft/kore/issues/8287)
* **harness:** the expand-proof check proves a flag in the environment its applies list names ([#8206](https://github.com/corekraft/kore/issues/8206)) ([086f305](https://github.com/corekraft/kore/commit/086f3055e490138aaadc4dcae79903281062fd81)), closes [#8203](https://github.com/corekraft/kore/issues/8203)
* **images:** the images caller pins app-images.yml at 17c325a7, and both trust lists name its signer ([#8196](https://github.com/corekraft/kore/issues/8196)) ([06dc960](https://github.com/corekraft/kore/commit/06dc96041ff659374d31593a4e5800e81c73b115)), closes [#8179](https://github.com/corekraft/kore/issues/8179)
* **images:** the images caller pins app-images.yml at b0cf702d, and both trust lists name its signer ([#8269](https://github.com/corekraft/kore/issues/8269)) ([0626234](https://github.com/corekraft/kore/commit/06262340213179feb47bcfc62f4f8578355d1eff)), closes [#8184](https://github.com/corekraft/kore/issues/8184)
* **kore:** the eval accepts a closed list of identity covers for three commits ([#8192](https://github.com/corekraft/kore/issues/8192)) ([17c325a](https://github.com/corekraft/kore/commit/17c325a7249ac73e60e6964dd2a2e4fd2eef0147))
* **nightly:** the live job cleans up on its scratch overlay and fetches the newest main chart lock ([#8164](https://github.com/corekraft/kore/issues/8164)) ([1e9c2a7](https://github.com/corekraft/kore/commit/1e9c2a72a11ee8280c0867ad6d57af46b778aa5b)), closes [#8123](https://github.com/corekraft/kore/issues/8123)
* **undercurrent:** keep the lane record out of the public run log ([#8178](https://github.com/corekraft/kore/issues/8178)) ([822a851](https://github.com/corekraft/kore/commit/822a851eb7eca8f8df2b96118f98bd7b4054fa29))
* **undercurrent:** the snapshot with lanes stays under the 64 KiB cap of the browser ([#8208](https://github.com/corekraft/kore/issues/8208)) ([5faaab6](https://github.com/corekraft/kore/commit/5faaab604b6e4483106d250ba5ba3cfdbda76ae5)), closes [#8199](https://github.com/corekraft/kore/issues/8199)


### Refactoring

* **cockpit:** give the record send a target ([#8284](https://github.com/corekraft/kore/issues/8284)) ([2dc5cf4](https://github.com/corekraft/kore/commit/2dc5cf443a739429ebc056e8519f66537a005f8b)), closes [#8154](https://github.com/corekraft/kore/issues/8154)
* **host-node:** delete the reboot playbook and the kore-vps inventory entry ([#8251](https://github.com/corekraft/kore/issues/8251)) ([9bedc35](https://github.com/corekraft/kore/commit/9bedc35bcaaa4a8337ac2c565d023002330751a3)), closes [#8173](https://github.com/corekraft/kore/issues/8173)
* **host-node:** remove the site playbook and the kore-agents entry ([#8237](https://github.com/corekraft/kore/issues/8237)) ([eb6f6ee](https://github.com/corekraft/kore/commit/eb6f6ee5e89d57ccc7ee951fb7e5a67880840688)), closes [#8173](https://github.com/corekraft/kore/issues/8173)
* **host-node:** the vps specs and the identities target follow epyc.yaml and kore-agent-runner ([#8195](https://github.com/corekraft/kore/issues/8195)) ([d8beee9](https://github.com/corekraft/kore/commit/d8beee9024517296fcb6f723a850ac64cc3e768e))
* **kore:** remove the one-time list of identity covers from kore eval ([#8262](https://github.com/corekraft/kore/issues/8262)) ([b0cf702](https://github.com/corekraft/kore/commit/b0cf702dce033b19dff40c4dfa73359fc1606c2c)), closes [#8184](https://github.com/corekraft/kore/issues/8184)
* **platform:** remove the vps host check, and refuse a vps run without --on-host with no network check ([#8233](https://github.com/corekraft/kore/issues/8233)) ([fda0683](https://github.com/corekraft/kore/commit/fda06837a78dfd52ba7605dc2c79e602368784f7)), closes [#8173](https://github.com/corekraft/kore/issues/8173)
* **platform:** the vps host layer drops the applied-commit check, and the vps-only messages say kore-vps expired ([#8201](https://github.com/corekraft/kore/issues/8201)) ([de67dd5](https://github.com/corekraft/kore/commit/de67dd52ae73a9b71802a426245bb27833a29e7a)), closes [#8173](https://github.com/corekraft/kore/issues/8173)
* **tailnet:** remove the kore-vps and kore-agents machines from the tailnet stack ([#8247](https://github.com/corekraft/kore/issues/8247)) ([d8f63bf](https://github.com/corekraft/kore/commit/d8f63bf8bdc17da365c7c69081efaacc2649ce53)), closes [#8173](https://github.com/corekraft/kore/issues/8173)


### Documentation

* **agent-runtime:** the runtime is Kata Cloud Hypervisor, and each workload requests its shape ([#8283](https://github.com/corekraft/kore/issues/8283)) ([5bcbdbb](https://github.com/corekraft/kore/commit/5bcbdbbf6f0a5bff4af0490b9306307658ccbb01)), closes [#7335](https://github.com/corekraft/kore/issues/7335)
* **host-node:** record that no playbook applies to kore-vps, and add the epyc lint task ([#8242](https://github.com/corekraft/kore/issues/8242)) ([f81af61](https://github.com/corekraft/kore/commit/f81af619b34a30333b83ed4deb63c1162a1f04cc)), closes [#8173](https://github.com/corekraft/kore/issues/8173)
* **ideas:** add the two proof ideas for the expand proof of the vps host refusal without --on-host ([#8216](https://github.com/corekraft/kore/issues/8216)) ([232fe28](https://github.com/corekraft/kore/commit/232fe282a903753a852d9591c12a557c2929e0fb)), closes [#8203](https://github.com/corekraft/kore/issues/8203)
* **ideas:** record the local proof of judge-expand-proof ([#8221](https://github.com/corekraft/kore/issues/8221)) ([bedb175](https://github.com/corekraft/kore/commit/bedb17580c738ca19295e8a213f18549548abb7d)), closes [#8203](https://github.com/corekraft/kore/issues/8203)
* **ideas:** record the vps proof of platform-vps-remote-refusal ([#8217](https://github.com/corekraft/kore/issues/8217)) ([9b2fa4f](https://github.com/corekraft/kore/commit/9b2fa4f1e463a2aa6b36ee355ea17f4ced14e58d)), closes [#8203](https://github.com/corekraft/kore/issues/8203)
* **tailnet:** state the limit of the way back before the next apply ([#8256](https://github.com/corekraft/kore/issues/8256)) ([1d7c4a8](https://github.com/corekraft/kore/commit/1d7c4a832f577f8ea9fbefab8162308ccd7c3c7d)), closes [#8240](https://github.com/corekraft/kore/issues/8240)

## [0.83.0](https://github.com/corekraft/kore/compare/v0.82.0...v0.83.0) (2026-12-21)


### Features

* **agent-runtime:** a memory lever in the agent-runner-spike role puts guest RAM below the cgroup ([#8166](https://github.com/corekraft/kore/issues/8166)) ([900556f](https://github.com/corekraft/kore/commit/900556ff31a4fb7d651af11d78c6ec96082f1bfd))
* **cockpit:** a dispatch workflow posts a lane record to the ingest API with its OIDC token ([#8158](https://github.com/corekraft/kore/issues/8158)) ([738a6bf](https://github.com/corekraft/kore/commit/738a6bfd01e121495f8eea546aaa84df43aea80f))
* **harness:** the workflow-permissions guard allows id-token write to the cockpit-lane-post workflow, job post only ([#8160](https://github.com/corekraft/kore/issues/8160)) ([5debcb4](https://github.com/corekraft/kore/commit/5debcb47a467e00aaeb11c2088164e81149de771))
* **undercurrent:** define the factory record that the factory posts to the ingest API ([#8149](https://github.com/corekraft/kore/issues/8149)) ([#8162](https://github.com/corekraft/kore/issues/8162)) ([1481b27](https://github.com/corekraft/kore/commit/1481b27754e9de7a252040be6bf73ee9e263689f))
* **undercurrent:** the BFF checks a lane record like the schema does ([#8148](https://github.com/corekraft/kore/issues/8148)) ([266a448](https://github.com/corekraft/kore/commit/266a44834316d52bd08e2d4ede25c2f6351d9042))
* **undercurrent:** the lane post route accepts the lane workflow's OIDC token and stores a lane record ([#8161](https://github.com/corekraft/kore/issues/8161)) ([74bacda](https://github.com/corekraft/kore/commit/74bacdad00840c948f1c3d6137f009bbfc44b60c))
* **undercurrent:** the snapshot read route returns the lane records ([#8167](https://github.com/corekraft/kore/issues/8167)) ([4821f57](https://github.com/corekraft/kore/commit/4821f574a41b2329f5b3fb2295e778123a46620c))


### Bug fixes

* **backstage:** clear the mysql2 advisory and the unused OSV ignore ([#8169](https://github.com/corekraft/kore/issues/8169)) ([b62c124](https://github.com/corekraft/kore/commit/b62c124096c74c313dadbe81c61e8702758bc338))

## [0.82.0](https://github.com/corekraft/kore/compare/v0.81.0...v0.82.0) (2026-12-21)


### Features

* **harness:** the workflow-permissions guard allows the signing scopes to the agent-writer-image workflow only ([#8156](https://github.com/corekraft/kore/issues/8156)) ([2978ef1](https://github.com/corekraft/kore/commit/2978ef1590d5039e8ab243ef94afc7697a0fb314))
* **host-node:** the spike role installs the pinned Firecracker release and the Kata runtime-rs runtime kata-firecracker on the devmapper pool, behind a flag with an undo flag, for row 2 of the hill-climb ([#8140](https://github.com/corekraft/kore/issues/8140)) ([2404a0b](https://github.com/corekraft/kore/commit/2404a0b9f87ac9dcda1be933cfdb7bc92ef26d42))
* **undercurrent:** define the lane record that a lane posts to the ingest API ([#8142](https://github.com/corekraft/kore/issues/8142)) ([ed24068](https://github.com/corekraft/kore/commit/ed24068d32f8fdd21a6c533050715c2e12b30b33))


### Documentation

* **agent-runtime:** a lead in an agent sandbox starts and steers its writers through a launcher service on the gateway at a second port, decided in an ADR ([#8145](https://github.com/corekraft/kore/issues/8145)) ([e45ed8b](https://github.com/corekraft/kore/commit/e45ed8b121e6a3b883102d0879dcc65ccf354a6f))

## [0.81.0](https://github.com/corekraft/kore/compare/v0.80.0...v0.81.0) (2026-12-21)


### Features

* **host-node:** the Agent Sandbox controller gets a security context by a JSON patch and watches only the sandbox namespaces ([#8116](https://github.com/corekraft/kore/issues/8116)) ([66c9dd8](https://github.com/corekraft/kore/commit/66c9dd8ef2ffb2241866fb7d8524cb9cfb515904))
* **host-node:** the Agent Sandbox controller gets Roles in the sandbox namespaces in place of its cluster-wide rights ([#8126](https://github.com/corekraft/kore/issues/8126)) ([5ca5798](https://github.com/corekraft/kore/commit/5ca579899126582a86522408c54759fd21771586))
* **host-node:** the privileged namespace of the spike accepts the RuntimeClass kata-dragonball beside kata-qemu-runtime-rs, and no other class ([#8119](https://github.com/corekraft/kore/issues/8119)) ([e0ae627](https://github.com/corekraft/kore/commit/e0ae627c4b1f4a5fb7edd3ba4b9d9a622312ced7))
* **host-node:** the spike role creates a devmapper thin pool on sparse loop files and a containerd devmapper snapshotter, behind a flag with an undo flag, for row 2 of the hill-climb ([#8133](https://github.com/corekraft/kore/issues/8133)) ([9ed4036](https://github.com/corekraft/kore/commit/9ed4036ba4ed357fa5e095709893c1f3f76bbec7))
* **host-node:** the spike role gives the spike service account namespaced rights on the Agent Sandbox resources, behind the Agent Sandbox flag ([#8115](https://github.com/corekraft/kore/issues/8115)) ([d15ff7c](https://github.com/corekraft/kore/commit/d15ff7cebb81c6003506221c113788c153f6b573))
* **host-node:** the spike role keeps a NetworkPolicy in the privileged namespace that closes the node, the API and the private ranges to its guests ([#8125](https://github.com/corekraft/kore/issues/8125)) ([2037dbc](https://github.com/corekraft/kore/commit/2037dbc7d271c288b6197a8fedd86bc54cea7744))


### Bug fixes

* **host-node:** the privileged egress policy template drops the empty ingress list, so that check mode of the role shows changed=0 ([#8132](https://github.com/corekraft/kore/issues/8132)) ([b0b4203](https://github.com/corekraft/kore/commit/b0b4203183ac86da8d24c92e0564e10435462c97))


### Documentation

* **agent-runtime:** ADR 0316 records the k3s-in-guest result, the controller namespace rule and the controller NetworkPolicy ([#8130](https://github.com/corekraft/kore/issues/8130)) ([ad79595](https://github.com/corekraft/kore/commit/ad79595c1ecd427e31ad00e3ae7b37ee15663f81))
* **agent-runtime:** the record 0316 holds the results of pass 2 and keeps open only the status over OSC 7501 and the message path ([#8121](https://github.com/corekraft/kore/issues/8121)) ([8f3f3ac](https://github.com/corekraft/kore/commit/8f3f3acb21ec0c0eafd097ad5eee7d217537e4ea))

## [0.80.0](https://github.com/corekraft/kore/compare/v0.79.1...v0.80.0) (2026-12-21)


### Features

* **agent-runtime:** a start counts and creates under one lock per suborg, so that parallel starts cannot pass the quota ([#8105](https://github.com/corekraft/kore/issues/8105)) ([963f0f5](https://github.com/corekraft/kore/commit/963f0f5b17c2c30bf429cae66c551cffac69d7a1))
* **agent-runtime:** the Kubernetes adapter keeps the request key of an agent sandbox as a pod label ([#8106](https://github.com/corekraft/kore/issues/8106)) ([1aa9189](https://github.com/corekraft/kore/commit/1aa9189510b2ff76e19b7a8d4b4e06e1ce46524e))
* **host-node:** the role gives the Kata shim a 30 second agent dial window by a runtime configuration copy ([#8107](https://github.com/corekraft/kore/issues/8107)) ([59e9d11](https://github.com/corekraft/kore/commit/59e9d11720209c5677296d3d826eeb4f66380e98))
* **host-node:** the spike role adds a Kata Dragonball RuntimeClass with a lower cpu overhead, so that the scheduler stop of 95 moves ([#8111](https://github.com/corekraft/kore/issues/8111)) ([b6127a5](https://github.com/corekraft/kore/commit/b6127a52db0f5dfa9c9b320015c301423fef9e0c))
* **host-node:** the spike role installs the pinned Agent Sandbox controller and CRDs behind agent_runner_spike_agent_sandbox, with an undo flag ([#8093](https://github.com/corekraft/kore/issues/8093)) ([1480df4](https://github.com/corekraft/kore/commit/1480df4f165b07185cf2eb97f8e2f1c574d6fb2f))


### Documentation

* **agent-runtime:** ADR 0316 chooses the Kata Dragonball runtime, provisional, after the hill-climb of sandbox runtimes ([#8104](https://github.com/corekraft/kore/issues/8104)) ([f953865](https://github.com/corekraft/kore/commit/f953865bad9639b8bd4e0bae6829414249f2e711))
* **agent-runtime:** ADR 0316 confirms the Kata Dragonball runtime after the proofs of the 30 second dial window ([#8112](https://github.com/corekraft/kore/issues/8112)) ([447ebfc](https://github.com/corekraft/kore/commit/447ebfc73861637cf1a27d03d2cf2eb45e90238d))

## [0.79.1](https://github.com/corekraft/kore/compare/v0.79.0...v0.79.1) (2026-12-21)


### Bug fixes

* **host-node:** the spike role gives the smolvm shim its environment through a k3s unit drop-in, so that the shim finds the agent rootfs ([#8097](https://github.com/corekraft/kore/issues/8097)) ([f4f0ad1](https://github.com/corekraft/kore/commit/f4f0ad1dd5b8d62f8833d76c38c940ef6ee8f49e))
* **host-node:** the spike role installs the gvisor-bin folder of the gVisor archive, so that runsc finds its sentry ([#8099](https://github.com/corekraft/kore/issues/8099)) ([ea6deae](https://github.com/corekraft/kore/commit/ea6deaeb5fd0687cf561aadefc2b9b8562f4d985))

## [0.79.0](https://github.com/corekraft/kore/compare/v0.78.0...v0.79.0) (2026-12-21)


### Features

* **agent-runtime:** a caller sees only the agent sandboxes that its grants name ([#8082](https://github.com/corekraft/kore/issues/8082)) ([00b2616](https://github.com/corekraft/kore/commit/00b26163e05d7f5445dac3c8aa78363b58b2c35b))
* **agent-runtime:** a scan that reads the whole guest and finds the needles that the platform holds ([#8067](https://github.com/corekraft/kore/issues/8067)) ([aef8608](https://github.com/corekraft/kore/commit/aef8608b38f7da3fce325d1d5100e2ca98fa8c44))
* **agent-runtime:** add the credential to an outgoing request outside the agent sandbox, from the secrets store ([#8071](https://github.com/corekraft/kore/issues/8071)) ([4666a01](https://github.com/corekraft/kore/commit/4666a015b6c3bce9e63236230e1716118f1da5d9))
* **agent-runtime:** hold each size, the warm pool, each quota and each expiry as one number ([#8062](https://github.com/corekraft/kore/issues/8062)) ([1bb6610](https://github.com/corekraft/kore/commit/1bb6610602e1ca7a0c763d6b752a42495a7727db))
* **agent-runtime:** list the agent sandboxes with the fields that Undercurrent and Lanes read ([#8078](https://github.com/corekraft/kore/issues/8078)) ([37c8cdd](https://github.com/corekraft/kore/commit/37c8cdd2e2ed4d3400b1cd9f5d9979e77bd000a3))
* **agent-runtime:** refuse a start above the quota of the suborg ([#8080](https://github.com/corekraft/kore/issues/8080)) ([bf970fa](https://github.com/corekraft/kore/commit/bf970fafcd2c03846e69221d0c7c1b372e8396dd))
* **agent-runtime:** start and get an agent sandbox through the cluster port ([#8069](https://github.com/corekraft/kore/issues/8069)) ([790f13b](https://github.com/corekraft/kore/commit/790f13b5104e60a4cf9cda2309c5e5a858503d8e))
* **agent-runtime:** start of an agent sandbox is safe to retry, a request key returns the stored agent sandbox ([#8090](https://github.com/corekraft/kore/issues/8090)) ([1b7821d](https://github.com/corekraft/kore/commit/1b7821d7384b9e9fef213f84fdc69dcf145376fc))
* **agent-runtime:** start the apps/agent-runtime Kotlin service dark behind the flag agent-runtime.sandbox-api ([#8060](https://github.com/corekraft/kore/issues/8060)) ([6e5d9e9](https://github.com/corekraft/kore/commit/6e5d9e921682df1a4fda42c887fa87ff5a5e7fbd))
* **agent-runtime:** the four states of an agent sandbox and the only moves between them ([#8063](https://github.com/corekraft/kore/issues/8063)) ([9282b72](https://github.com/corekraft/kore/commit/9282b72236f9f4a4459eae325330709eacf2fdd6))
* **agent-runtime:** the HTTP client of the Kubernetes API that reads its service-account token from a file ([#8079](https://github.com/corekraft/kore/issues/8079)) ([13cd83e](https://github.com/corekraft/kore/commit/13cd83e0bb42a7957f8177fbbd3274e38388a188))
* **agent-runtime:** the interim grants of the factory suborg as one list that Identity approves ([#8068](https://github.com/corekraft/kore/issues/8068)) ([419b4ec](https://github.com/corekraft/kore/commit/419b4ec7a561b518557eb529e72a954db16e14fc))
* **agent-runtime:** the Kubernetes adapter sets the state of an agent sandbox and lists the agent sandboxes of a suborg ([#8075](https://github.com/corekraft/kore/issues/8075)) ([c9864b0](https://github.com/corekraft/kore/commit/c9864b02038d87f234cbd741df72109065db2492))
* **agent-runtime:** the Kubernetes API interface, its recording fake, and create, find and delete of an agent sandbox ([#8073](https://github.com/corekraft/kore/issues/8073)) ([ff1acbd](https://github.com/corekraft/kore/commit/ff1acbd7b77957d26a5ae22de72d9f282f4d25fa))
* **agent-runtime:** the links to the telemetry and the transcript of an agent sandbox ([#8076](https://github.com/corekraft/kore/issues/8076)) ([2289cc5](https://github.com/corekraft/kore/commit/2289cc54c6537c313c9d89ac9fa98fee0b6555bb))
* **agent-runtime:** the pod manifest of one agent sandbox, with the toleration, the size and no secret ([#8070](https://github.com/corekraft/kore/issues/8070)) ([973f49b](https://github.com/corekraft/kore/commit/973f49ba5276bf15f7ebffbe366e62974012a351))
* **agent-runtime:** the SandboxCluster port and an in-memory fake, with the model of an agent sandbox ([#8066](https://github.com/corekraft/kore/issues/8066)) ([54cf42b](https://github.com/corekraft/kore/commit/54cf42b998c6e60fef8758314cc1b2256f51c8b0))
* **agent-runtime:** the scan also finds the three well-known token prefixes ([#8074](https://github.com/corekraft/kore/issues/8074)) ([ee8414c](https://github.com/corekraft/kore/commit/ee8414c2047b0a2f5e537a63b39ba45952ea8277))
* **agent-runtime:** the warm pool that refills to 2 and stops at the quota ([#8086](https://github.com/corekraft/kore/issues/8086)) ([3f96e80](https://github.com/corekraft/kore/commit/3f96e80607649bcb54910c7160358680f7bdd096))
* **ci:** check.yml and full.yml run the tests of apps/agent-runtime and count their Gradle results ([#8064](https://github.com/corekraft/kore/issues/8064)) ([ffc0e10](https://github.com/corekraft/kore/commit/ffc0e1007795baf34f4036d2392a0992d6049fe4))
* **host-node:** the spike role adds the Cloud Hypervisor, Dragonball and gVisor runtimes as RuntimeClasses, each behind a flag with an undo flag ([#8095](https://github.com/corekraft/kore/issues/8095)) ([268fd8f](https://github.com/corekraft/kore/commit/268fd8fe5a60490899b920dfdee9cf20248cdab2))
* **host-node:** the spike role installs the smolvm containerd shim as the RuntimeClass smolvm, behind agent_runner_spike_smolvm with an undo flag ([#8092](https://github.com/corekraft/kore/issues/8092)) ([3b571e9](https://github.com/corekraft/kore/commit/3b571e93510683b0fcbadfbb73d0c7e662f0ebdb))


### Documentation

* **agent-runtime:** the spike record holds the memory of ten real writer sessions and the Kata dial finding ([#8083](https://github.com/corekraft/kore/issues/8083)) ([2f93ac6](https://github.com/corekraft/kore/commit/2f93ac60f8387041159e22a8a1c5dc272b6fb059))
* **agent-runtime:** the start rate of guests in the record of the spike holds only for the small guests, and the live size starts one guest at a time ([#8087](https://github.com/corekraft/kore/issues/8087)) ([b845929](https://github.com/corekraft/kore/commit/b845929a20ac4c5a96e4e0f49b813a11bbc55666))

## [0.78.0](https://github.com/corekraft/kore/compare/v0.77.0...v0.78.0) (2026-12-21)


### Features

* **host-node:** the role creates a privileged namespace behind an admission policy for Kata guests, behind agent_runner_spike_kata_privileged ([#8053](https://github.com/corekraft/kore/issues/8053)) ([f132619](https://github.com/corekraft/kore/commit/f1326194b9ed36347a91dae6bdcce45e703e97ac))
* **host-node:** the role pins the Kata RuntimeClass overhead at 100m and 200Mi and recreates the immutable RuntimeClass when it differs ([#8056](https://github.com/corekraft/kore/issues/8056)) ([4eea655](https://github.com/corekraft/kore/commit/4eea6555a7a4f47c743e98bec4d351dacbd96eb8))


### Bug fixes

* **host-node:** the check mode of the Kata install reaches the end of the play on a fresh host ([#8046](https://github.com/corekraft/kore/issues/8046)) ([58c6c39](https://github.com/corekraft/kore/commit/58c6c398292f7c39b597868ba9ee7ab8c9d3193d))


### Performance

* **release:** bring back the parallel mirror step with a TUF cache copy per image ([#8045](https://github.com/corekraft/kore/issues/8045)) ([1411e35](https://github.com/corekraft/kore/commit/1411e35cfd469aeeb752558b826e9e8bd4851f9f))


### Documentation

* **agent-runtime:** record the answers of the spike on Kata and move its open points to results ([#8052](https://github.com/corekraft/kore/issues/8052)) ([c1d7353](https://github.com/corekraft/kore/commit/c1d73530079f3a284ce4c63cf51deab32d4c8251))
* **agent-runtime:** record the capacity of the node, the double count of the overhead and k3s in a guest ([#8059](https://github.com/corekraft/kore/issues/8059)) ([872894f](https://github.com/corekraft/kore/commit/872894f153113814294527a299950276b303ec55))

## [0.77.0](https://github.com/corekraft/kore/compare/v0.76.1...v0.77.0) (2026-12-20)


### Features

* **host-node:** remove the KVM device plugin of the spike cluster from the role and delete its DaemonSet ([#8036](https://github.com/corekraft/kore/issues/8036)) ([44f4565](https://github.com/corekraft/kore/commit/44f4565ac42d9402fee7db9bbaeb6cc2cd55173a))
* **host-node:** the role installs pinned Kata Containers 4.5.0 as the RuntimeClass kata-qemu-runtime-rs on the spike k3s, behind agent_runner_spike_kata ([#8042](https://github.com/corekraft/kore/issues/8042)) ([4b8f512](https://github.com/corekraft/kore/commit/4b8f512967019241524c4bb1fb7b02c36949f975))
* **host-node:** the role removes the Kata install of the spike k3s behind agent_runner_spike_kata_remove ([#8044](https://github.com/corekraft/kore/issues/8044)) ([38e500f](https://github.com/corekraft/kore/commit/38e500f62d7c0ab57dbc6314d300bc53eec279ab))


### Bug fixes

* **host-node:** the KVM device plugin mounts only /dev/kvm, so its container starts ([#8031](https://github.com/corekraft/kore/issues/8031)) ([1cf6d87](https://github.com/corekraft/kore/commit/1cf6d87872390087ffc5959c10729aafffb09fd9))


### Documentation

* **agent-runtime:** the agent sandbox runs on Kata Containers and adopts Agent Sandbox for the warm pool ([#8038](https://github.com/corekraft/kore/issues/8038)) ([2cbd835](https://github.com/corekraft/kore/commit/2cbd835d9d7af66e5f6aec28d4c516d1e8438783))

## [0.76.1](https://github.com/corekraft/kore/compare/v0.76.0...v0.76.1) (2026-12-20)


### Performance

* **release:** sign and verify mirror images eight at a time ([#8028](https://github.com/corekraft/kore/issues/8028)) ([9ded557](https://github.com/corekraft/kore/commit/9ded557f03a6c350a10dc4d84a98ea1c82b24965))

## [0.76.0](https://github.com/corekraft/kore/compare/v0.75.0...v0.76.0) (2026-12-20)


### Features

* **host-node:** apply the pinned KVM device plugin behind the spike access flag ([#8027](https://github.com/corekraft/kore/issues/8027)) ([08fe1a9](https://github.com/corekraft/kore/commit/08fe1a9ff7daa21f1997fb1a593642b31ba9dd8a))
* **images:** the approved entry of the Keycloak image with the session mapper ([#8019](https://github.com/corekraft/kore/issues/8019)) ([59df378](https://github.com/corekraft/kore/commit/59df37889eb175c4b02e7c640167205022c3fa44))


### Bug fixes

* **host-node:** the removal of the k3s installer links tests the stat key islnk, not islink ([#8023](https://github.com/corekraft/kore/issues/8023)) ([dd0632d](https://github.com/corekraft/kore/commit/dd0632d9734d093d4ab73f2d6536e32d8108545a))


### Performance

* **release:** the mirror job copies only the digests that the mirror lacks ([#8020](https://github.com/corekraft/kore/issues/8020)) ([bd08524](https://github.com/corekraft/kore/commit/bd08524e7f69a9bfe1b27b75c423db0fcf86e131))


### Refactoring

* **kore:** move two flag argument helpers behind platformFlagArgs so platform-domain.ts leaves the import override ([#8014](https://github.com/corekraft/kore/issues/8014)) ([f4528ba](https://github.com/corekraft/kore/commit/f4528baa17b7f23ffebc30ed9ab7a0f3aaf89265))

## [0.75.0](https://github.com/corekraft/kore/compare/v0.74.0...v0.75.0) (2026-12-20)


### Features

* **agent-runner-spike:** add the spike access objects and their render, behind a flag that is off by default ([#7932](https://github.com/corekraft/kore/issues/7932)) ([5a4f45d](https://github.com/corekraft/kore/commit/5a4f45d4d42284ae5df9a96b601de2e96751a101))
* **agent-runner-spike:** the spike session gets its access tasks, a kubeconfig and the removal of the installer links ([#7949](https://github.com/corekraft/kore/issues/7949)) ([673f6c9](https://github.com/corekraft/kore/commit/673f6c99314e4b926d3cadc34d8932513bf21b96))
* **app-release:** move the nonprod undercurrent release to the Kore-built images of 25ce6d43 ([#7965](https://github.com/corekraft/kore/issues/7965)) ([82d17b3](https://github.com/corekraft/kore/commit/82d17b3ab6ea9364effe1e36c1340f7733eaa8b5))
* **app-release:** move the prod undercurrent release to the Kore-built images of 25ce6d43 ([#8002](https://github.com/corekraft/kore/issues/8002)) ([ac00d82](https://github.com/corekraft/kore/commit/ac00d82a4b0192ba88579be35e773805b0b98622))
* **backup:** the restore drill creates the auditor role before the load ([#7942](https://github.com/corekraft/kore/issues/7942)) ([08d672f](https://github.com/corekraft/kore/commit/08d672f01bc08d07adc4185c816f54f4246d3305))
* **backup:** the weekly restore drill states the loss window ([#7918](https://github.com/corekraft/kore/issues/7918)) ([4031cbb](https://github.com/corekraft/kore/commit/4031cbba967454f91fb39b8ee32217c96d6682c5))
* **cli:** kore local up skips each local sops decrypt that has no age identity, behind a feature flag ([#8000](https://github.com/corekraft/kore/issues/8000)) ([0280b0f](https://github.com/corekraft/kore/commit/0280b0faaea8a4965ee4589b987c6749035d3bad))
* **cli:** the device authorization grant of kore login, dark behind kore-login (part 1 of 2) ([#7998](https://github.com/corekraft/kore/issues/7998)) ([ff73917](https://github.com/corekraft/kore/commit/ff7391704866bbe6bc8c260111962e6518aadfa4))
* **factory:** a docs-only change skips five jobs and keeps the unit tier ([#7928](https://github.com/corekraft/kore/issues/7928)) ([18d4957](https://github.com/corekraft/kore/commit/18d49574005581ad53cfe88e02191504e92cbf62))
* **harness:** a spawn from a stale bundle refuses or warns with the next step ([#7982](https://github.com/corekraft/kore/issues/7982)) ([9f350dd](https://github.com/corekraft/kore/commit/9f350dd37cbca8f881b8be4ff5727e659f15bd6c))
* **harness:** feature-flagged accepts a flip of a declared app flag that adds its activation entry ([#7975](https://github.com/corekraft/kore/issues/7975)) ([4f6a9b2](https://github.com/corekraft/kore/commit/4f6a9b226a8ddc336cf70cbd4cec806b39719ad7))
* **harness:** feature-flagged accepts a flip of a declared flag that adds its activation entry ([#7955](https://github.com/corekraft/kore/issues/7955)) ([1f05e26](https://github.com/corekraft/kore/commit/1f05e267c293722af77c11296f8838e5a013d348))
* **harness:** feature-flagged names the flags file of an app flag that no file declares ([#7986](https://github.com/corekraft/kore/issues/7986)) ([21e77fc](https://github.com/corekraft/kore/commit/21e77fcdb4d7f9ae63001ce407161e7a044fb9a6))
* **identity:** declare the flag grants-service, off in every environment ([#7964](https://github.com/corekraft/kore/issues/7964)) ([6b41e1d](https://github.com/corekraft/kore/commit/6b41e1d16104e92c20d46c1557f226e4567d1c08))
* **identity:** the Dockerfile and the database claim of Grants for the local app route ([#7976](https://github.com/corekraft/kore/issues/7976)) ([826c61e](https://github.com/corekraft/kore/commit/826c61e636d35a2de6cb24b6be9c4f1d88bc4b39))
* **identity:** the image build of Grants as a tar file with Jib ([#7969](https://github.com/corekraft/kore/issues/7969)) ([22eca33](https://github.com/corekraft/kore/commit/22eca335692e9b69b34751c8595c07def0b91202))
* **identity:** the migration Job and the writable temporary folder in the workload chart of Grants ([#7968](https://github.com/corekraft/kore/issues/7968)) ([1ad3570](https://github.com/corekraft/kore/commit/1ad35709b55ece4fdcf1e45992c67db7a5aa03d9))
* **images:** the Service record may name a signing repository that defaults to repository ([#8005](https://github.com/corekraft/kore/issues/8005)) ([14dfe2e](https://github.com/corekraft/kore/commit/14dfe2e42f5bd3075f7c78e2edc63c316a254eb6))
* **kore-api:** the Undercurrent service record names its domain ([#7894](https://github.com/corekraft/kore/issues/7894)) ([ebbd678](https://github.com/corekraft/kore/commit/ebbd678645bf42855b305636f10319627e1b822e))
* **kore:** hand the Keycloak clients of the flag service to the platform-keycloak chart while flag-service is on ([#8012](https://github.com/corekraft/kore/issues/8012)) ([d5e8d0f](https://github.com/corekraft/kore/commit/d5e8d0fc4e87e5d7313e89db80a71c19836809fe))
* **kore:** prod image policy accepts the app-images signer at 35f131b5 ([#7988](https://github.com/corekraft/kore/issues/7988)) ([cd7ab05](https://github.com/corekraft/kore/commit/cd7ab05834a5f8ef02862371b63d7c27aff5dcdc))
* **lanes:** one pure function that rolls the spend of requests up to a product ([#7977](https://github.com/corekraft/kore/issues/7977)) ([4e62b81](https://github.com/corekraft/kore/commit/4e62b81ab236abf9cac6010652ac43abfa501c32))
* **lanes:** read the GitHub credential from a file or a variable, and use the fake port without it ([#7953](https://github.com/corekraft/kore/issues/7953)) ([f5b441e](https://github.com/corekraft/kore/commit/f5b441ea0b6326ff2e33e773d0480a5f2eedc677))
* **lanes:** set the pattern of the claim key in the claims contract ([#7943](https://github.com/corekraft/kore/issues/7943)) ([bd2fcc5](https://github.com/corekraft/kore/commit/bd2fcc566f7cacce6ca6ec30cac1482e1843a81c))
* **lanes:** the event model, the schema of the eleven kinds and the validator ([#7946](https://github.com/corekraft/kore/issues/7946)) ([522b653](https://github.com/corekraft/kore/commit/522b6533afd3956fffe3482c34a8570903068aa1))
* **lanes:** the event port, the fake that feeds fixtures and the fixture file ([#7951](https://github.com/corekraft/kore/issues/7951)) ([940398d](https://github.com/corekraft/kore/commit/940398dc8400a83af886c0f1a5546939e295dd24))
* **lanes:** the MCP server module of Lanes, with no tool and no state ([#7944](https://github.com/corekraft/kore/issues/7944)) ([924438b](https://github.com/corekraft/kore/commit/924438b69f893d26ecd18b3a16ff44763a9a336a))
* **lanes:** the OpenAPI contract of queues, next claim and the slot event stream ([#7963](https://github.com/corekraft/kore/issues/7963)) ([f30fc00](https://github.com/corekraft/kore/commit/f30fc0033180b3f2f8a8d15f9b4c726acd041eb6))
* **lanes:** the OpenAPI contract of requests and their state moves ([#7935](https://github.com/corekraft/kore/issues/7935)) ([c8f6e64](https://github.com/corekraft/kore/commit/c8f6e6423d9d77bd1611632a1dbf75c619029ff1))
* **lanes:** the OpenAPI contract of the numbers and the normal age of a product ([#7978](https://github.com/corekraft/kore/issues/7978)) ([d72b1a0](https://github.com/corekraft/kore/commit/d72b1a0626ea6fb49bce62f8ea622d8eb0ac0d58))
* **lanes:** the OpenAPI contract of the other claim calls: read, list, give back and end ([#7925](https://github.com/corekraft/kore/issues/7925)) ([536f0f4](https://github.com/corekraft/kore/commit/536f0f40f88946c18627dc621c19cba957feb8da))
* **lanes:** the OpenAPI contract of the queue calls and their shared parts ([#7952](https://github.com/corekraft/kore/issues/7952)) ([e6f1d00](https://github.com/corekraft/kore/commit/e6f1d00fb8661a143d0bc37d87604142be98c6e9))
* **lanes:** the OpenAPI contract of the timeline and of spend ([#7950](https://github.com/corekraft/kore/issues/7950)) ([4bed277](https://github.com/corekraft/kore/commit/4bed277020c16e8ace5fede0bf2c6edfeb1c76eb))
* **lanes:** the OpenAPI contract of weights, slots and the audit entry ([#7933](https://github.com/corekraft/kore/issues/7933)) ([63705eb](https://github.com/corekraft/kore/commit/63705eb3992f5300ce1665f88a134cda56a36327))
* **lanes:** the parsing of a set-weight body, with the codes weight-invalid and bad-request ([#7981](https://github.com/corekraft/kore/issues/7981)) ([860c0ac](https://github.com/corekraft/kore/commit/860c0acaad5884c642484fedd341dec0efef7534))
* **lanes:** the real GitHub adapter for reads, with the credential given by the caller of the adapter ([#7940](https://github.com/corekraft/kore/issues/7940)) ([25888cd](https://github.com/corekraft/kore/commit/25888cdce2e3308f6432a5604a0b64bccc83c917))
* **lanes:** the routes of the weights, behind the lanes-weights flag, with the wiring and the CSRF exemption of the bearer API ([#7989](https://github.com/corekraft/kore/issues/7989)) ([a0d504c](https://github.com/corekraft/kore/commit/a0d504cd47cb86b081550acacecdad7f00c19f20))
* **lanes:** the rule file schema, a CI check for it, and the file of defaults ([#7924](https://github.com/corekraft/kore/issues/7924)) ([79738ad](https://github.com/corekraft/kore/commit/79738adaf4397d4d5793234dc2424e9b023a08dc))
* **lanes:** the weight store behind a port, the open-claim port and the weight board ([#7980](https://github.com/corekraft/kore/issues/7980)) ([d701369](https://github.com/corekraft/kore/commit/d7013692d2a0095155c573e3753fc0a911ad35b8))
* **undercurrent:** copy the lane line and the BFF ingest of the products sync at 0cffb9c ([#7959](https://github.com/corekraft/kore/issues/7959)) ([25ce6d4](https://github.com/corekraft/kore/commit/25ce6d43d005614d6383414c423ccf8432c5b383))
* **undercurrent:** copy the products and service domain sync from corekraft/undercurrent at c582156 ([#7941](https://github.com/corekraft/kore/issues/7941)) ([2834ba5](https://github.com/corekraft/kore/commit/2834ba59c1ec9022b9768e397ecef5e77bd2d9a8))


### Bug fixes

* **agent-runner-spike:** the kubeconfig write skips in check mode, so a check-mode run shows the diff of the other access tasks ([#8008](https://github.com/corekraft/kore/issues/8008)) ([2776b82](https://github.com/corekraft/kore/commit/2776b820f36f324ec9f365a1f56adeabcdbe9ef3))
* **cli:** the skip of kore local up decides per file whether an age identity is a recipient ([#8010](https://github.com/corekraft/kore/issues/8010)) ([95a8fa9](https://github.com/corekraft/kore/commit/95a8fa9a1ea24881d77e8db9472e42ddadf32e4a))
* **harness:** the judge queue reads corekraft/kore only and holds no undercurrent head ([#7985](https://github.com/corekraft/kore/issues/7985)) ([83a64f3](https://github.com/corekraft/kore/commit/83a64f372161de20296e3a6f01e5edc79f8d4cb4))
* **harness:** the release-proof spec resets its mocks before each test ([#7993](https://github.com/corekraft/kore/issues/7993)) ([dd4b50d](https://github.com/corekraft/kore/commit/dd4b50d91495a6fe51b96df21d1736e09c29195b))
* **harness:** the setup of the judge builds the kore CLI so that a claim check gives a verdict ([#7936](https://github.com/corekraft/kore/issues/7936)) ([5274c5c](https://github.com/corekraft/kore/commit/5274c5c58f605dbac9b190d5d3414f7a9586957c))
* **identity:** the Grants Jib image test no longer forbids the local Dockerfile ([#7987](https://github.com/corekraft/kore/issues/7987)) ([f7fe724](https://github.com/corekraft/kore/commit/f7fe72402b3689bec6273f6e86ab0a227bcedb40))
* **images:** label the Keycloak image with the repository so GHCR links its package ([#7954](https://github.com/corekraft/kore/issues/7954)) ([bfeee67](https://github.com/corekraft/kore/commit/bfeee6742e585b60818e35ea6402b1d7cc7f9f6a))
* **lanes:** name the token URL of every contract relatively, so the environment resolves it ([#7970](https://github.com/corekraft/kore/issues/7970)) ([dbca8d2](https://github.com/corekraft/kore/commit/dbca8d2aa89c195d3964c66da00a82576a067232))
* **platform-canary:** seed the canary audit table, its trigger and its reader grant, behind database-backups ([#7926](https://github.com/corekraft/kore/issues/7926)) ([a18d38c](https://github.com/corekraft/kore/commit/a18d38c282342033996588153ea53b5e5bb7c16d))


### Refactoring

* **cli:** serviceCommand moves to commands-product.ts with no behaviour change ([#8001](https://github.com/corekraft/kore/issues/8001)) ([239c9c4](https://github.com/corekraft/kore/commit/239c9c4a9a5ca72acb9a3de7c3537d6038c38003))


### Documentation

* **cli:** the Kore CLI logs a person in with the device authorization grant and a public client ([#7999](https://github.com/corekraft/kore/issues/7999)) ([639e198](https://github.com/corekraft/kore/commit/639e198d9c9bc7942af2a1695fabc7ac20dea338))
* **operations:** name corekraft/kore as the signing repository in the Undercurrent verify command ([#7983](https://github.com/corekraft/kore/issues/7983)) ([db2dbaf](https://github.com/corekraft/kore/commit/db2dbaf671ec350b5bdc81282927d7c2cc845833))
* **plan:** name the spike ticket 7335 and record the spike token file ([#7945](https://github.com/corekraft/kore/issues/7945)) ([485a7c6](https://github.com/corekraft/kore/commit/485a7c661fcf1cf855a4696854c63d969de87454))

## [0.74.0](https://github.com/corekraft/kore/compare/v0.73.0...v0.74.0) (2026-12-20)


### Features

* **agent-runner-spike:** set INSTALL_K3S_SYMLINK to skip in the k3s install task ([#7919](https://github.com/corekraft/kore/issues/7919)) ([e40cc53](https://github.com/corekraft/kore/commit/e40cc53723bf1116528abcdc3f79706d7a2d21d0))
* **app-release:** move the nonprod undercurrent release to the Kore-built images of b0e39b5c ([#7849](https://github.com/corekraft/kore/issues/7849)) ([5ddd58a](https://github.com/corekraft/kore/commit/5ddd58a439e4da6c8698b8e8ce7324b8e0477fb5))
* **backup:** load the ledger copy credential from a systemd credential, behind ledger-offsite-copy ([#7156](https://github.com/corekraft/kore/issues/7156)) ([5bece32](https://github.com/corekraft/kore/commit/5bece3228d72602fbbec9425c815bef478bbd80c))
* **backup:** read the ledger copy credential from a systemd credential ([#7150](https://github.com/corekraft/kore/issues/7150)) ([1ba295c](https://github.com/corekraft/kore/commit/1ba295c0ae7be6342dc2a4016ea4bd99c078f2ed))
* **backup:** the weekly restore drill checks the append-only audit table ([#7751](https://github.com/corekraft/kore/issues/7751)) ([efd93d5](https://github.com/corekraft/kore/commit/efd93d5dd864743a78ab4ab862e944698ca3cc99))
* **cli:** a lint refuses an unquoted yes, no, on, off, y, n, null or ~ in the Service records ([#7893](https://github.com/corekraft/kore/issues/7893)) ([ceb6b54](https://github.com/corekraft/kore/commit/ceb6b5449ee36f843774f2e41083dd90f48acfa5))
* **cli:** the remaining readers parse a Service record as YAML, not only JSON ([#7843](https://github.com/corekraft/kore/issues/7843)) ([098fa77](https://github.com/corekraft/kore/commit/098fa77b7d4c85971d2f8db2cb6d5afca3ad7ac2))
* **cockpit:** map the attachments row to the mandate:attachments label ([#7830](https://github.com/corekraft/kore/issues/7830)) ([84fc639](https://github.com/corekraft/kore/commit/84fc639cbbb0b7e4fad2e24e7b734c493920173b))
* **factory:** a pull request cancels the superseded runs of its older heads ([#7870](https://github.com/corekraft/kore/issues/7870)) ([e5cbb2a](https://github.com/corekraft/kore/commit/e5cbb2a5fd4cc23afc4a19ef9ea8f581e69d927c))
* **factory:** add the Capability line to a ticket body and list the tickets that lack it ([#7727](https://github.com/corekraft/kore/issues/7727)) ([6a96c24](https://github.com/corekraft/kore/commit/6a96c242942ae160256d9e7131ea14b53f92cdb6))
* **factory:** capability status writes the state token built-dark ([#7741](https://github.com/corekraft/kore/issues/7741)) ([6518e2f](https://github.com/corekraft/kore/commit/6518e2f80af274c5e88fed4a82e70aa15a1ad55d)), closes [#7224](https://github.com/corekraft/kore/issues/7224)
* **factory:** declare the flag runtime-proof-checks, off in local ([#7787](https://github.com/corekraft/kore/issues/7787)) ([a3b5faa](https://github.com/corekraft/kore/commit/a3b5faa2584e26780e866d8fca7b6d9c8377f66d))
* **factory:** draw a stratified sample of first-attempt runs, seeded, at most 100 ([#7852](https://github.com/corekraft/kore/issues/7852)) ([cdae201](https://github.com/corekraft/kore/commit/cdae201c133fbadfd040370d751b003238ffff1f))
* **factory:** list the workflow cuts of the pull request workflows, read from origin/main with git ([#7850](https://github.com/corekraft/kore/issues/7850)) ([3dd76f1](https://github.com/corekraft/kore/commit/3dd76f13216e7f4d5449c4b27c4e208c07ea5970))
* **factory:** measure each workflow's runs, reruns, queue wait and wall minutes from the run list ([#7841](https://github.com/corekraft/kore/issues/7841)) ([93835e2](https://github.com/corekraft/kore/commit/93835e2562ee8e0d0764cb875bde8163bf19c6fa))
* **factory:** parse and check the Capability line of a ticket or pull request text ([#7627](https://github.com/corekraft/kore/issues/7627)) ([213e2b2](https://github.com/corekraft/kore/commit/213e2b2976f8aa44076b7e9e79071ca375c71ab5))
* **factory:** read the jobs of a sample of runs, one call each, spaced two seconds apart ([#7858](https://github.com/corekraft/kore/issues/7858)) ([b075cc4](https://github.com/corekraft/kore/commit/b075cc4a0787de7afb2cc46116361df067f9c198))
* **factory:** read the PRODUCT.md file of each product, valid files and refusals ([#7723](https://github.com/corekraft/kore/issues/7723)) ([018121a](https://github.com/corekraft/kore/commit/018121aa6e503f6f930fc5659c24ef767a175b01)), closes [#7211](https://github.com/corekraft/kore/issues/7211)
* **factory:** read the run list of a window in halved windows under a list cap ([#7823](https://github.com/corekraft/kore/issues/7823)) ([2d6b5d6](https://github.com/corekraft/kore/commit/2d6b5d65fc5fd1e07505fed8d98c1c46b875db9b))
* **factory:** read the selection options of harness capability backfill ([#7728](https://github.com/corekraft/kore/issues/7728)) ([a3e6a2c](https://github.com/corekraft/kore/commit/a3e6a2c75326adfc9e9c0d3dd19c60902ab31e7b))
* **factory:** the declaration audit checks the Capability line when given a capability map ([#7724](https://github.com/corekraft/kore/issues/7724)) ([6548e6d](https://github.com/corekraft/kore/commit/6548e6d5dd082daf66372d4fec9bed41a43a9e15)), closes [#7253](https://github.com/corekraft/kore/issues/7253)
* **factory:** the judge sends back a proof that does not show the intent ([#7896](https://github.com/corekraft/kore/issues/7896)) ([60f64c2](https://github.com/corekraft/kore/commit/60f64c2abe3729ce4fbf76fd10b4deb029139296))
* **factory:** the merge tools add the Safety-pattern trailer to the squash commit ([#7786](https://github.com/corekraft/kore/issues/7786)) ([0b04085](https://github.com/corekraft/kore/commit/0b04085a03c4fe928c62eb837b6f990f8cc25ff7))
* **factory:** the reader of the capability list accepts the state token built-dark ([#7608](https://github.com/corekraft/kore/issues/7608)) ([6d88176](https://github.com/corekraft/kore/commit/6d88176522aa2b1bc4a73c774c2c70ddf9a2b1a5))
* **factory:** ticket review returns a ticket with a runtime effect and no Runtime proof section ([#7883](https://github.com/corekraft/kore/issues/7883)) ([415f4e1](https://github.com/corekraft/kore/commit/415f4e101a86f9284cc802f9416538fcdee5d35a))
* **factory:** triage keeps a ticket without a valid Capability line out of ready-for-agent ([#7725](https://github.com/corekraft/kore/issues/7725)) ([8b125fc](https://github.com/corekraft/kore/commit/8b125fc2adae09152ebc02ef968c7766635c7cab))
* **flagger:** let advance move a flag from stage 3 to stage 4 ([#7820](https://github.com/corekraft/kore/issues/7820)) ([cb2290a](https://github.com/corekraft/kore/commit/cb2290afcd51a33e8deb27a5dc60c4b3f510e285))
* **flagger:** remove the 24-hour minimum and the refusal STAGE_TOO_SHORT ([#7784](https://github.com/corekraft/kore/issues/7784)) ([b47d091](https://github.com/corekraft/kore/commit/b47d091ffd99e43cc503b07e98d22b9a36f10149))
* **grants:** the workload chart reads the datasource settings from the database Secret ([#7840](https://github.com/corekraft/kore/issues/7840)) ([adad118](https://github.com/corekraft/kore/commit/adad118fd945000f31f8ec4e92ce347ba8d5d5b7))
* **harness:** add intent-mismatch to the send-back categories ([#7859](https://github.com/corekraft/kore/issues/7859)) ([7065e75](https://github.com/corekraft/kore/commit/7065e7507121d9d7bcc3f1af2f9714290fe7f1f5))
* **host-node:** add the agent-runner-spike role, off by default ([#7880](https://github.com/corekraft/kore/issues/7880)) ([0ccd0a7](https://github.com/corekraft/kore/commit/0ccd0a7b99834ca837ef72354a97ffec5072f6d2))
* **host-node:** add the check mode of the agent runner canary ([#7826](https://github.com/corekraft/kore/issues/7826)) ([9a059d2](https://github.com/corekraft/kore/commit/9a059d2d1ecc954502f305066edd468381bd7493))
* **host-node:** add the rules-equal and snapshot modes to the agent runner canary ([#7847](https://github.com/corekraft/kore/issues/7847)) ([2f841f0](https://github.com/corekraft/kore/commit/2f841f063d6c61fe2ee964c7c70f9ed95e7fddee))
* **host-node:** render the join access from kore-nonprod to kore-agent-runner ([#7813](https://github.com/corekraft/kore/issues/7813)) ([019bcec](https://github.com/corekraft/kore/commit/019bcec8b9746b733ce247061f267f842e79491c))
* **host-node:** the agent runner spike installs standalone k3s behind a flag ([#7898](https://github.com/corekraft/kore/issues/7898)) ([db504d3](https://github.com/corekraft/kore/commit/db504d312f0bece3c4f8a59bba3ff96551562b7d))
* **identity:** add the agentClients chart value, off, to platform-keycloak ([#7648](https://github.com/corekraft/kore/issues/7648)) ([c1a8894](https://github.com/corekraft/kore/commit/c1a8894c7f02bd31a909a83f67327c9200634853))
* **identity:** add the HikariCP pool and the JDBI libraries to the Grants app ([#7772](https://github.com/corekraft/kore/issues/7772)) ([74ccadc](https://github.com/corekraft/kore/commit/74ccadc6955bb92a205bfe0b7fc058f6a1f82913))
* **identity:** the Gradle project of the session mapper with the check of the session name ([#7749](https://github.com/corekraft/kore/issues/7749)) ([fca2a64](https://github.com/corekraft/kore/commit/fca2a645727182a9a6addf7c8342f396289bcb61))
* **identity:** the Grants app requires TLS to its database in its own settings ([#7842](https://github.com/corekraft/kore/issues/7842)) ([f58f7e0](https://github.com/corekraft/kore/commit/f58f7e02489f5c0a390759e4b2f119167a571d99))
* **identity:** the Grants app wires the JDBI grant store on the pooled data source ([#7828](https://github.com/corekraft/kore/issues/7828)) ([662eca5](https://github.com/corekraft/kore/commit/662eca5614737aefd9b97c1fd151fbcbf58f706a))
* **identity:** the JDBI grant store replaces the JDBC grant store ([#7797](https://github.com/corekraft/kore/issues/7797)) ([0b7a344](https://github.com/corekraft/kore/commit/0b7a344568da03f870f2abb4c1a6795b0b7f44e2))
* **identity:** the Kore CLI identity client with the device-code credential and no roles ([#7805](https://github.com/corekraft/kore/issues/7805)) ([1ee4a74](https://github.com/corekraft/kore/commit/1ee4a74b2e0d68e5b1a42c4acb5b2e991fde7ec0))
* **identity:** the migrate command of Grants uses a pooled data source ([#7807](https://github.com/corekraft/kore/issues/7807)) ([9dacdb1](https://github.com/corekraft/kore/commit/9dacdb1dc7c0e271c0fa6dcb623dbd9e4c95e6df))
* **identity:** the platform-keycloak chart renders one client for each agent role when agentClients is on ([#7755](https://github.com/corekraft/kore/issues/7755)) ([7d072d2](https://github.com/corekraft/kore/commit/7d072d260944c88719b6289719cf5003e7329755))
* **identity:** the platform-keycloak chart renders the public client of the Kore CLI when cliClient is on ([#7857](https://github.com/corekraft/kore/issues/7857)) ([40f6b98](https://github.com/corekraft/kore/commit/40f6b98719f2a0a4236cc71aae00684099f1633c))
* **identity:** the pure check that each OpenAPI operation states its scope ([#7738](https://github.com/corekraft/kore/issues/7738)) ([ee766b9](https://github.com/corekraft/kore/commit/ee766b99edfa52f088888e340660b0999a2dd0cd))
* **identity:** the pure function that turns one OpenAPI operation into one MCP tool ([#7619](https://github.com/corekraft/kore/issues/7619)) ([c4efaef](https://github.com/corekraft/kore/commit/c4efaefc67b237fbcd2aee52605d076e658d308e))
* **identity:** the session mapper sets the claim kore_session and refuses a token with an invalid session name ([#7844](https://github.com/corekraft/kore/issues/7844)) ([7f37831](https://github.com/corekraft/kore/commit/7f3783117473c4921f170d85e8cac98ce79039bd))
* **images:** add the Keycloak image Dockerfile with the session mapper ([#7862](https://github.com/corekraft/kore/issues/7862)) ([8026b80](https://github.com/corekraft/kore/commit/8026b8079d07e70827be11c416147ba16a11df92))
* **images:** release the Keycloak image with the session mapper, signed only after the provider-load check ([#7914](https://github.com/corekraft/kore/issues/7914)) ([55352cc](https://github.com/corekraft/kore/commit/55352ccc87874ee928d359dea4797eae14befd5d))
* **kore-api:** refuse an unknown domain slug with its reason and next step ([#7626](https://github.com/corekraft/kore/issues/7626)) ([4e282f7](https://github.com/corekraft/kore/commit/4e282f7ae00cb191e8313fc8896f7ae6fe5937c8)), closes [#7218](https://github.com/corekraft/kore/issues/7218)
* **kore-api:** the attachment record and the status row carry the domain of the service ([#7743](https://github.com/corekraft/kore/issues/7743)) ([c0c2396](https://github.com/corekraft/kore/commit/c0c23969c31dc479f73511670664f02465ab242b))
* **kore-api:** the deploy hook builds the real product adapters from the endpoints that its caller gives ([#7798](https://github.com/corekraft/kore/issues/7798)) ([853cd3c](https://github.com/corekraft/kore/commit/853cd3c026a49d30da26f3cc1d8daba05de888f9))
* **kore-api:** the gate lists the known domains and passes them to the attach step ([#7781](https://github.com/corekraft/kore/issues/7781)) ([0570ed0](https://github.com/corekraft/kore/commit/0570ed0ea2bba9e2bd52ebb4fa2e8bda77a72671))
* **kore-api:** the request reader parses a Service record as YAML, not only JSON ([#7814](https://github.com/corekraft/kore/issues/7814)) ([914a487](https://github.com/corekraft/kore/commit/914a4876f774a8c6f35cb5d31f85c055a270f635))
* **kore-api:** the request reader puts the record's domain on each request ([#7578](https://github.com/corekraft/kore/issues/7578)) ([38ccaff](https://github.com/corekraft/kore/commit/38ccaff6c94e039141d41a76235b38f62dc9bf19)), closes [#7217](https://github.com/corekraft/kore/issues/7217)
* **kore:** compose kore-config-delivery features from a commit behind config-delivery-composer ([#7658](https://github.com/corekraft/kore/issues/7658)) ([d4a5cc3](https://github.com/corekraft/kore/commit/d4a5cc3743cc6676b9f42c6eaea203ca523df8b2))
* **kore:** compose the release values of kore-config-delivery from git ([#7632](https://github.com/corekraft/kore/issues/7632)) ([e43b960](https://github.com/corekraft/kore/commit/e43b9603cb6312520ef65b2b6c6095eab3405d5b))
* **kore:** nonprod image policy accepts the app-images signer at 35f131b5 ([#7697](https://github.com/corekraft/kore/issues/7697)) ([70e220b](https://github.com/corekraft/kore/commit/70e220bc6a7d4c666232cc0e30f6a0c0724858ad))
* **kore:** read each Service record as block-style YAML through one pinned module ([#7684](https://github.com/corekraft/kore/issues/7684)) ([3d17920](https://github.com/corekraft/kore/commit/3d17920b6bfaf8d098c6da3974ed6785dc435613))
* **lanes:** declare the eight Lanes flags, all off, with one flag reader ([#7891](https://github.com/corekraft/kore/issues/7891)) ([bbcd9ff](https://github.com/corekraft/kore/commit/bbcd9ff2a8317f255427f4aac3c894d0f8078719))
* **lanes:** fail closed on every call without a valid token ([#7921](https://github.com/corekraft/kore/issues/7921)) ([bc0b896](https://github.com/corekraft/kore/commit/bc0b89613ccaf2676c021c52d78e8ebdf650a536))
* **lanes:** one pure function that picks the product for a free slot ([#7901](https://github.com/corekraft/kore/issues/7901)) ([b20f4fa](https://github.com/corekraft/kore/commit/b20f4fa4cb80d75eeb8fedd54307b4dadae3a2dd))
* **lanes:** one redaction check for every text that Lanes stores or writes ([#7900](https://github.com/corekraft/kore/issues/7900)) ([f8f5dda](https://github.com/corekraft/kore/commit/f8f5dda4461065e4b4a584e3b887f618dac9c855))
* **lanes:** the build files of the Lanes service, copied from the Undercurrent service ([#7822](https://github.com/corekraft/kore/issues/7822)) ([f933841](https://github.com/corekraft/kore/commit/f933841d1ab5379278018f6530a06ea0a8ea8756))
* **lanes:** the GitHub port with a fake and a contract test ([#7902](https://github.com/corekraft/kore/issues/7902)) ([ad7d0a9](https://github.com/corekraft/kore/commit/ad7d0a93482141444f0fc916dcef590a5526ee90))
* **lanes:** the Gradle wrapper scripts and jar of the Lanes service ([#7856](https://github.com/corekraft/kore/issues/7856)) ([7f2dd05](https://github.com/corekraft/kore/commit/7f2dd05ce30355a19a3e2f0f3841b8512cd2a6bc))
* **lanes:** the Lanes application class, its health route and a readme ([#7878](https://github.com/corekraft/kore/issues/7878)) ([d8b9658](https://github.com/corekraft/kore/commit/d8b96588a581dd7fb24f868beec709e9423f02f7))
* **lanes:** the OpenAPI contract of the claims API with its contract test ([#7892](https://github.com/corekraft/kore/issues/7892)) ([a8c0dcf](https://github.com/corekraft/kore/commit/a8c0dcf89225fc950ad8e6e2d3481935ad4f5592))
* **lanes:** the rule file schema and the check that reads a rule file against it ([#7910](https://github.com/corekraft/kore/issues/7910)) ([0ad6fc1](https://github.com/corekraft/kore/commit/0ad6fc1be20999edd8426d8db468b0a2630fad8e))
* **platform:** read each hostname's Certificate and DNS link live ([#7754](https://github.com/corekraft/kore/issues/7754)) ([5cd0149](https://github.com/corekraft/kore/commit/5cd01497f272b0cc5304e3d1236c509a3bf68669))
* **portability:** skip the chartless app lanes until its charts land ([#7833](https://github.com/corekraft/kore/issues/7833)) ([783bb1f](https://github.com/corekraft/kore/commit/783bb1f2352d5a94933b0bceb81e257fbc7fa9c1))
* **secrets:** the OpenAPI document of the secrets API ([#7780](https://github.com/corekraft/kore/issues/7780)) ([e549a24](https://github.com/corekraft/kore/commit/e549a24bd31883398de464ad67a74746856bee49))
* **suborgs:** the Service records are in block style ([#7866](https://github.com/corekraft/kore/issues/7866)) ([1bc1b07](https://github.com/corekraft/kore/commit/1bc1b0760d939680cb4440e4b556350a9de7845d))
* **undercurrent:** copy the mandate rows screen sync from corekraft/undercurrent at fc8ee104c ([#7846](https://github.com/corekraft/kore/issues/7846)) ([e3b86b8](https://github.com/corekraft/kore/commit/e3b86b8a2d6a9af0ca2ca130cfaaa76f52c8237d))
* **undercurrent:** copy the mandates section sync from corekraft/undercurrent at 3125d1e0c ([#7785](https://github.com/corekraft/kore/issues/7785)) ([b0e39b5](https://github.com/corekraft/kore/commit/b0e39b5ce708ec78a546877b2a8a370aaba7fde5))
* **undercurrent:** read the PRODUCT.md files and the domain folders of the repository for the publisher ([#7709](https://github.com/corekraft/kore/issues/7709)) ([e5245d6](https://github.com/corekraft/kore/commit/e5245d61afabd0403ad89499e163ac290fef978c))
* **undercurrent:** the harness snapshot check accepts the products and the domain of each service ([#7713](https://github.com/corekraft/kore/issues/7713)) ([0a42f3d](https://github.com/corekraft/kore/commit/0a42f3d24c0ca3348ed2c74aa6066a9f747e7f4c))


### Bug fixes

* **cockpit:** count tickets in one GraphQL query and name the cause of an unknown count ([#7602](https://github.com/corekraft/kore/issues/7602)) ([4947123](https://github.com/corekraft/kore/commit/4947123107f617bfca733d0ae395b94191d6de24))
* **factory:** page the open pull requests for the factory budget read ([#7675](https://github.com/corekraft/kore/issues/7675)) ([49ec941](https://github.com/corekraft/kore/commit/49ec941800c3b05ee49e5ebe005e4e392d2b9632))
* **factory:** read only the labels of the linked issues and the ticket ([#7776](https://github.com/corekraft/kore/issues/7776)) ([dcb5d5a](https://github.com/corekraft/kore/commit/dcb5d5afee872672a945decd900da8137ceff134))
* **factory:** the writer role runs at effort high in its definition and in the decision of the agent roles ([#7808](https://github.com/corekraft/kore/issues/7808)) ([9bb0c7d](https://github.com/corekraft/kore/commit/9bb0c7d93d76b2ef2e2391a727f2f4d3a3add176))
* **factory:** the writer role runs at effort high, as the standing rule says ([#7777](https://github.com/corekraft/kore/issues/7777)) ([b95fac7](https://github.com/corekraft/kore/commit/b95fac73b339b9f841bb55bd4dc95e569def550d))
* **grants:** the migrate command pools two connections ([#7821](https://github.com/corekraft/kore/issues/7821)) ([0a3fd86](https://github.com/corekraft/kore/commit/0a3fd8621cc60e5730148afcf9a1bb2f00d89845))
* **harness:** count the new Step 9 stage record sentence in the spec ([#7764](https://github.com/corekraft/kore/issues/7764)) ([8b0d7e5](https://github.com/corekraft/kore/commit/8b0d7e5081f2a85d686ada8a5d76258e25e3aed1))
* **harness:** the hostname claims check refuses when kore cannot give a verdict ([#7909](https://github.com/corekraft/kore/issues/7909)) ([ea8ed7f](https://github.com/corekraft/kore/commit/ea8ed7fced675d92c19bb09cf3854010305e5ae1))
* **kore:** read the app under a subfolder in kore eval ([#7567](https://github.com/corekraft/kore/issues/7567)) ([35f131b](https://github.com/corekraft/kore/commit/35f131b583f2e56a8e4cadf513b914981a5ff696))


### Refactoring

* **harness:** derive the category lists of the flow line specs from SEND_BACK_CATEGORIES ([#7848](https://github.com/corekraft/kore/issues/7848)) ([8f71e95](https://github.com/corekraft/kore/commit/8f71e95e95d3b01f412cba6d366f9ea8d0ac905a))
* **harness:** derive the category lists of the ledger and flow specs from SEND_BACK_CATEGORIES ([#7690](https://github.com/corekraft/kore/issues/7690)) ([dec6c27](https://github.com/corekraft/kore/commit/dec6c27dc7acfcee6644fc882bf2b1cb65c6f1c4))
* **harness:** derive the category lists of the send-back line and integration specs from SEND_BACK_CATEGORIES ([#7691](https://github.com/corekraft/kore/issues/7691)) ([f0507c5](https://github.com/corekraft/kore/commit/f0507c56dbb7f1bbbc13ff4a8c75783127bf55f9))
* **harness:** derive the category strings of the judge send-back command from SEND_BACK_CATEGORIES ([#7782](https://github.com/corekraft/kore/issues/7782)) ([58620ec](https://github.com/corekraft/kore/commit/58620ec4698e9d281cb530ee247a5cee821f26e1))
* **kore-api:** remove the sync record store ([#7633](https://github.com/corekraft/kore/issues/7633)) ([2bd3a0c](https://github.com/corekraft/kore/commit/2bd3a0cd5ffdfdcf588f364f17cfda1cc1b920a9))
* **kore-api:** the attach step requires the known domains, and the gate passes none yet ([#7760](https://github.com/corekraft/kore/issues/7760)) ([576f0a5](https://github.com/corekraft/kore/commit/576f0a524e2e3c0fe6e5bfca5cd7ca52b5e6d7fc))


### Documentation

* **agent-runtime:** add the agent-sandboxes capability ([#7773](https://github.com/corekraft/kore/issues/7773)) ([bd75ce8](https://github.com/corekraft/kore/commit/bd75ce8b0d4ae0431639dcf25ec1a15fd17055ef))
* **agent-runtime:** add the capability archive to the capabilities file of the agent runtime ([#7809](https://github.com/corekraft/kore/issues/7809)) ([b3aa8fb](https://github.com/corekraft/kore/commit/b3aa8fb65e0b65283897adcc7f1d2f2353b2c269))
* **agent-runtime:** add the capability herdr-steering to the capabilities file of the agent runtime ([#7824](https://github.com/corekraft/kore/issues/7824)) ([ebef721](https://github.com/corekraft/kore/commit/ebef721cfaf136d2b0226adaf58d1402266a5595))
* **agent-runtime:** add the capability interim-grants to the capabilities file ([#7836](https://github.com/corekraft/kore/issues/7836)) ([8421cca](https://github.com/corekraft/kore/commit/8421ccae795eea6c474cdb6a3ffcb468a0b151c3))
* **agent-runtime:** add the capability lane-move to the capabilities file ([#7845](https://github.com/corekraft/kore/issues/7845)) ([cd31f58](https://github.com/corekraft/kore/commit/cd31f58a1455eb5313228eb01efda84c64488897))
* **agent-runtime:** add the capability proof-grant to the capabilities file ([#7881](https://github.com/corekraft/kore/issues/7881)) ([93000c2](https://github.com/corekraft/kore/commit/93000c25a835fceebba5615e3b74e7ec90c84890))
* **agent-runtime:** add the capability proof-identities to the capabilities file of the agent runtime ([#7908](https://github.com/corekraft/kore/issues/7908)) ([a540091](https://github.com/corekraft/kore/commit/a54009135621bfa80cfcd829cb95e29faa14517a))
* **agent-runtime:** add the capability runtime-proof-browser to the capabilities file ([#7874](https://github.com/corekraft/kore/issues/7874)) ([ca2f83d](https://github.com/corekraft/kore/commit/ca2f83d049e7cf91c549850f90865ef896ccf3eb))
* **agent-runtime:** add the capability sandbox-image to the capabilities file ([#7853](https://github.com/corekraft/kore/issues/7853)) ([8e2b381](https://github.com/corekraft/kore/commit/8e2b38185442e2f3980c87a88b6138757985be06))
* **agent-runtime:** add the capability token-path to the capabilities file ([#7863](https://github.com/corekraft/kore/issues/7863)) ([150cfbd](https://github.com/corekraft/kore/commit/150cfbd90dab63159e128878c0e68e1748e6cfd3))
* **agent-runtime:** add the capability warm-pool to the capabilities file ([#7871](https://github.com/corekraft/kore/issues/7871)) ([3f16e63](https://github.com/corekraft/kore/commit/3f16e63ced205fe1c8e909c10aa915d32b7ca4a8))
* **factory:** add the plan for one GitHub App per lane ([#7791](https://github.com/corekraft/kore/issues/7791)) ([9ef23f0](https://github.com/corekraft/kore/commit/9ef23f01bf89347866fc88bc7c5a1ea5c548a319))
* **factory:** the pull request template asks for the Capability line ([#7726](https://github.com/corekraft/kore/issues/7726)) ([7770802](https://github.com/corekraft/kore/commit/7770802e6eef3e0b1247f958ccea63e2cce8b3fa)), closes [#7256](https://github.com/corekraft/kore/issues/7256)
* **factory:** turn the section 'Not yet a capability' into entries for kore-api ([#7630](https://github.com/corekraft/kore/issues/7630)) ([0c32fdb](https://github.com/corekraft/kore/commit/0c32fdb5eee912cbc26f621ba0088d718da9b17b)), closes [#7236](https://github.com/corekraft/kore/issues/7236)
* **flagger:** the README names no 24-hour minimum and a stage 4 that advance reaches ([#7835](https://github.com/corekraft/kore/issues/7835)) ([712bcaa](https://github.com/corekraft/kore/commit/712bcaa0fe37b28e28f47c075e23c07c2ec6da28))
* **flagger:** the README names the local start path ([#7746](https://github.com/corekraft/kore/issues/7746)) ([233f78d](https://github.com/corekraft/kore/commit/233f78d75cfcc96a90f88f9c349cbdb916542f31)), closes [#7669](https://github.com/corekraft/kore/issues/7669)
* **host-node:** add the capability agent-runner-canary to the capabilities file ([#7810](https://github.com/corekraft/kore/issues/7810)) ([536bfc8](https://github.com/corekraft/kore/commit/536bfc80d9e13134a8bde049437113cc304e4119))
* **host-node:** add the capability agent-runner-cleanup to the capabilities file ([#7825](https://github.com/corekraft/kore/issues/7825)) ([1ec66b4](https://github.com/corekraft/kore/commit/1ec66b4e49215e9e1b43cad82dcc147b970b8430))
* **host-node:** the agent-sandbox-node capability enters the host node file ([#7775](https://github.com/corekraft/kore/issues/7775)) ([30aa0c8](https://github.com/corekraft/kore/commit/30aa0c81989bc3f99d6ed6d0fe62bc48d0a92942))
* **host-node:** the migration plan of kore-agent-runner, in six stages ([#7865](https://github.com/corekraft/kore/issues/7865)) ([e8737d1](https://github.com/corekraft/kore/commit/e8737d1dc7bce1924ff46df3417e0484007f5df4))
* **identity:** correct the schema text of agentClients, which says the chart renders no agent clients ([#7907](https://github.com/corekraft/kore/issues/7907)) ([d688c02](https://github.com/corekraft/kore/commit/d688c02eb4d4f9cbfca12217457b9acd579cde0e))
* **identity:** the ADR that sets HikariCP and JDBI as the data layer of Grants ([#7770](https://github.com/corekraft/kore/issues/7770)) ([69be491](https://github.com/corekraft/kore/commit/69be4917c2a77d5817097b7361b4edc4704f44e6))
* **identity:** the SPIRE spike answers yes, with jti set on the workload entry ([#7889](https://github.com/corekraft/kore/issues/7889)) ([488df1b](https://github.com/corekraft/kore/commit/488df1be92c9801b3a9a4dd6ffed6ca5ce0079cd))
* **identity:** withdraw the nonprod preview exception in the ADR on token exchange and the session claim ([#7750](https://github.com/corekraft/kore/issues/7750)) ([1b43800](https://github.com/corekraft/kore/commit/1b43800626b9e0d601ec6342b62c0a6edf8ddd7d))
* **images:** narrow the Keycloak runtime exception to one image and add its end condition ([#7855](https://github.com/corekraft/kore/issues/7855)) ([0396016](https://github.com/corekraft/kore/commit/0396016e9168a072ad60d97fa1467daf38995ac9))
* **kore-api:** put back two ADR notes under the capabilities and reword the charter line on decided ([#7698](https://github.com/corekraft/kore/issues/7698)) ([39040da](https://github.com/corekraft/kore/commit/39040da954626b25bbefbfa75c61b32240989a5d)), closes [#7694](https://github.com/corekraft/kore/issues/7694)
* **lanes:** enter the seven capabilities of Lanes at state decided ([#7739](https://github.com/corekraft/kore/issues/7739)) ([a2e8970](https://github.com/corekraft/kore/commit/a2e8970934e4923bca81849edff080afb82a8542))
* **plans:** make five old rules of the Flag Service Plan agree with the runtime proof decision ([#7748](https://github.com/corekraft/kore/issues/7748)) ([80aceff](https://github.com/corekraft/kore/commit/80aceff6bd0078f19052537d5341ab2b9f4324c6))
* **plans:** rewrite the open items of Step 9 of the Flag Service Plan to match the runtime proof decision ([#7686](https://github.com/corekraft/kore/issues/7686)) ([a31a351](https://github.com/corekraft/kore/commit/a31a351c2d0a654375f886b7d9a7c496d807880e)), closes [#7641](https://github.com/corekraft/kore/issues/7641)
* **undercurrent:** add the product-card entry to the capability list ([#7631](https://github.com/corekraft/kore/issues/7631)) ([a7fd070](https://github.com/corekraft/kore/commit/a7fd070866eadbaa0b25b2d1a73544518afb3449)), closes [#7242](https://github.com/corekraft/kore/issues/7242)

## [0.73.0](https://github.com/corekraft/kore/compare/v0.72.0...v0.73.0) (2026-12-19)


### Features

* **agents:** add the weekly drill timer and service to kore-agents, off by default ([#6431](https://github.com/corekraft/kore/issues/6431)) ([dfed34a](https://github.com/corekraft/kore/commit/dfed34a8e620ad10a83f08eb1406635b2c2bbdee))
* **agents:** give the weekly drill its own account, age and node tools, and a PostgreSQL package behind the database-backups flag ([#6487](https://github.com/corekraft/kore/issues/6487)) ([a76087d](https://github.com/corekraft/kore/commit/a76087da2557c495045d4b1a5a73cb7ce84e2352))
* **agents:** run the weekly drill from root-owned staged files, behind database-backups ([#6493](https://github.com/corekraft/kore/issues/6493)) ([f679d51](https://github.com/corekraft/kore/commit/f679d51ec828ef784fb5173182e2f1391df96e2b))
* **agents:** set the drill account up on the loop host and gate only the drill run on database-backups ([#6615](https://github.com/corekraft/kore/issues/6615)) ([3533650](https://github.com/corekraft/kore/commit/3533650d536d048d2ae5f57a52caf977726832f1))
* **agents:** the drill-only identity is made once on kore-agents and only its public recipient is shown ([#6373](https://github.com/corekraft/kore/issues/6373)) ([ce66f16](https://github.com/corekraft/kore/commit/ce66f16a755b28328f6f6f3878b0009dabddd898)), closes [#6267](https://github.com/corekraft/kore/issues/6267)
* **app-release:** add kore delivery-pass, a read-only command that decides one delivery pass ([#6576](https://github.com/corekraft/kore/issues/6576)) ([a033b9f](https://github.com/corekraft/kore/commit/a033b9f1d4dece611c79f3d8041404133f0842b8))
* **app-release:** add the change scope check for bump and flag-state pull requests ([#6552](https://github.com/corekraft/kore/issues/6552)) ([2832213](https://github.com/corekraft/kore/commit/2832213ecaebf9d0ab987f33d5d988a0d87fcf6d))
* **app-release:** admit a flag turn-on only after the five manifest checks pass ([#6560](https://github.com/corekraft/kore/issues/6560)) ([d9bd9cf](https://github.com/corekraft/kore/commit/d9bd9cf7b7d92f12db1ea97285f7917cda6c3038))
* **app-release:** check flag state changes, refusing turn-ons until the manifest check lands ([#6554](https://github.com/corekraft/kore/issues/6554)) ([cfe2bf8](https://github.com/corekraft/kore/commit/cfe2bf8502dd60191edf8b692cf4576128d1a8d1))
* **app-release:** decide one delivery pass for one app behind its flags ([#6568](https://github.com/corekraft/kore/issues/6568)) ([df59530](https://github.com/corekraft/kore/commit/df5953058fb15ac1727e5b310d83f89c4e329705))
* **app-release:** move the nonprod undercurrent release to 359addff ([#7003](https://github.com/corekraft/kore/issues/7003)) ([f674772](https://github.com/corekraft/kore/commit/f674772ce5d8afd43ca20e7fb4c350a62e6448f2))
* **app-release:** move the nonprod undercurrent release to fc8ee104 ([#7099](https://github.com/corekraft/kore/issues/7099)) ([1853069](https://github.com/corekraft/kore/commit/185306931c3f88fc28a61b008c0671c5d3ca67cb))
* **app-release:** order each app's delivery queue behind app-delivery-queue ([#6551](https://github.com/corekraft/kore/issues/6551)) ([cac6495](https://github.com/corekraft/kore/commit/cac6495732ed3e8d5f87074743f40a8ae64fd021)), closes [#1578](https://github.com/corekraft/kore/issues/1578)
* **app-release:** plan a revert to a verified digest and reject the bad one ([#6508](https://github.com/corekraft/kore/issues/6508)) ([3330e22](https://github.com/corekraft/kore/commit/3330e228a117241eb8de7acd1148b9247d7a8ace))
* **app-release:** run the revert pass for an unhealthy bump behind app-delivery-revert ([#6518](https://github.com/corekraft/kore/issues/6518)) ([45ca06d](https://github.com/corekraft/kore/commit/45ca06d1186cc9496965238a794e7d19c64a1ea1))
* **app-release:** turn app-delivery-queue on in nonprod under an owner waiver ([#6589](https://github.com/corekraft/kore/issues/6589)) ([c59a330](https://github.com/corekraft/kore/commit/c59a33005096cd016cee2dfa10c23b8b0f61825a))
* **app-release:** turn app-delivery-revert on in nonprod under an owner waiver ([#6642](https://github.com/corekraft/kore/issues/6642)) ([e1ba868](https://github.com/corekraft/kore/commit/e1ba8686b466a3d339fe9abe61bbd8480960af91))
* **backup:** add BackupRequest CustomResourceDefinition ([#6543](https://github.com/corekraft/kore/issues/6543)) ([0db1711](https://github.com/corekraft/kore/commit/0db1711520a3ba7c296ca4a80b29995de91efd16))
* **backup:** add the backup freshness row that reads each backed-up database ([#6516](https://github.com/corekraft/kore/issues/6516)) ([e62483c](https://github.com/corekraft/kore/commit/e62483c88961845d4423610a0f12ff88c720a3f9))
* **backup:** add the drill evidence file store and the outside-prefix refusal probe ([#6445](https://github.com/corekraft/kore/issues/6445)) ([60c9c02](https://github.com/corekraft/kore/commit/60c9c02245b9abb29970124f6e5f94f0eece27e7))
* **backup:** give the canary daily backup the drill-only public recipient ([#6707](https://github.com/corekraft/kore/issues/6707)) ([273fed7](https://github.com/corekraft/kore/commit/273fed78a4d7a5907359c740fbb9c0d88fd34d2d))
* **backup:** kore backup policy reads KORE_BACKUP_ENDPOINT at run time ([#6350](https://github.com/corekraft/kore/issues/6350)) ([f207710](https://github.com/corekraft/kore/commit/f20771048e276db75b1e94379d6e57fd35784842))
* **backup:** kore backup write-credential writes the backup-write Secret from stdin ([#6376](https://github.com/corekraft/kore/issues/6376)) ([f94e93f](https://github.com/corekraft/kore/commit/f94e93fa1c6c6111243d97eaa3a8be09940c8418))
* **backup:** refuse a read outside the canary prefix before the weekly drill reads ([#6460](https://github.com/corekraft/kore/issues/6460)) ([c34190f](https://github.com/corekraft/kore/commit/c34190f6535b702fbc54f2b2f880e7401fa09d93))
* **backup:** refuse and record each backup request before a run starts ([#6490](https://github.com/corekraft/kore/issues/6490)) ([b72a8ed](https://github.com/corekraft/kore/commit/b72a8ed813f34a84254556bf132639b42bf74d9c))
* **backup:** render the SeaweedFS identities from a root-only file outside git ([#6410](https://github.com/corekraft/kore/issues/6410)) ([745c2c4](https://github.com/corekraft/kore/commit/745c2c43d3119da761275b17634caef43aff4b02))
* **backup:** run the request watcher loop and its command ([#6526](https://github.com/corekraft/kore/issues/6526)) ([d10370d](https://github.com/corekraft/kore/commit/d10370d6a5471b84833349f4962071b1e33b515e))
* **backup:** run the weekly restore drill from the built entry point behind database-backups ([#6478](https://github.com/corekraft/kore/issues/6478)) ([83128dd](https://github.com/corekraft/kore/commit/83128dd458f9764777e15f776a13baacf15299ee))
* **backup:** show the freshness and unprotected rows in platform status ([#6521](https://github.com/corekraft/kore/issues/6521)) ([4e8593f](https://github.com/corekraft/kore/commit/4e8593f5622a81926c3a708432fa82e689f661e0))
* **backup:** skip the ledger copy with a named message, not a failure ([#7128](https://github.com/corekraft/kore/issues/7128)) ([e93e3b8](https://github.com/corekraft/kore/commit/e93e3b857d9e65b03dc7ff2dee066af97f1c3da1))
* **backup:** start the watcher's run from the daily CronJob template ([#6514](https://github.com/corekraft/kore/issues/6514)) ([8e323ac](https://github.com/corekraft/kore/commit/8e323ac1e90b28c97d77870863a4bbfdba07e561))
* **backup:** the daily dump job refuses a render with no write Secret name ([#6377](https://github.com/corekraft/kore/issues/6377)) ([ab0f987](https://github.com/corekraft/kore/commit/ab0f987e64e7cf06e4f5749bd9acf5b6b0ffe440))
* **backup:** the drill status reads none when no weekly drill is recorded ([#6500](https://github.com/corekraft/kore/issues/6500)) ([a387029](https://github.com/corekraft/kore/commit/a387029a5fd9c6219acb32dc1d15f2a7ee1e1909))
* **backup:** the freshness record carries the weekly drill status ([#6351](https://github.com/corekraft/kore/issues/6351)) ([4813914](https://github.com/corekraft/kore/commit/481391430e1096d412ae9984c24ec50a9453b85d)), closes [#6269](https://github.com/corekraft/kore/issues/6269)
* **backup:** wait for the BackupRequest result, with a retry on a failed read ([#6557](https://github.com/corekraft/kore/issues/6557)) ([91574f8](https://github.com/corekraft/kore/commit/91574f8d7c5505e4d84c08fb9ddb8ed252bca46a))
* **backup:** warn when the newest listed ledger copy is stale or the list is denied ([#7135](https://github.com/corekraft/kore/issues/7135)) ([121ff28](https://github.com/corekraft/kore/commit/121ff2809dbe84ba9ff161c20b38b756f12ce0f9))
* **backup:** wire the weekly drill's outside-prefix probe to the object store ([#6472](https://github.com/corekraft/kore/issues/6472)) ([3a8775d](https://github.com/corekraft/kore/commit/3a8775d84690786bf3a58048c4ada7d22bb51a03))
* **chart:** probe the backup watcher by HTTP on /readyz and /livez ([#6869](https://github.com/corekraft/kore/issues/6869)) ([e68968f](https://github.com/corekraft/kore/commit/e68968f7e3137e1bc2aa919c1e937777875deb18))
* **ci:** add a dispatched two-source probe of the external Gateway ([#6721](https://github.com/corekraft/kore/issues/6721)) ([f098d94](https://github.com/corekraft/kore/commit/f098d945f093ab8989eddddcd5a2637c83c06b1f))
* **ci:** add the two-source probe script with send and record modes ([#6764](https://github.com/corekraft/kore/issues/6764)) ([aa3cb4e](https://github.com/corekraft/kore/commit/aa3cb4edf4a406936f1b1fcad52c24014c971885))
* **cockpit:** the mandates section shows the agent runtime and products rows ([#7327](https://github.com/corekraft/kore/issues/7327)) ([7d04e5a](https://github.com/corekraft/kore/commit/7d04e5ada7490a97079e802916453adcad537137))
* **cockpit:** the mandates section shows the lanes row ([#7408](https://github.com/corekraft/kore/issues/7408)) ([78996db](https://github.com/corekraft/kore/commit/78996db261631299144bb3363c5503754ac878f8))
* **config:** declare the acme-one-certificate flag, off in every overlay ([#6450](https://github.com/corekraft/kore/issues/6450)) ([85132dc](https://github.com/corekraft/kore/commit/85132dc8b62ec870b3865e18a3ebd9c11fb6200d))
* **config:** kore validate refuses an encrypted secret file off the exception list and a credentials reference that is not a name ([#6374](https://github.com/corekraft/kore/issues/6374)) ([6163fa6](https://github.com/corekraft/kore/commit/6163fa690ea163c1cf4ecd909fdafd9598303b8b))
* **config:** name the declared databases that backup does not protect ([#6512](https://github.com/corekraft/kore/issues/6512)) ([61b1797](https://github.com/corekraft/kore/commit/61b1797393d05145e4be84c5e845a7fa90f3776c))
* **data-protection:** name the unset recovery recipient in the backup job check ([#6423](https://github.com/corekraft/kore/issues/6423)) ([bb27a04](https://github.com/corekraft/kore/commit/bb27a046627ec137fa4d610714907678f31c21f3))
* **drill:** run the canary drill on the local server when PGHOST is set ([#6515](https://github.com/corekraft/kore/issues/6515)) ([d0da2f3](https://github.com/corekraft/kore/commit/d0da2f3963f2fd250f851d73d6b80175747e4c5c))
* **factory:** capability status accepts an entry that no decision has settled yet ([#7350](https://github.com/corekraft/kore/issues/7350)) ([1443bfa](https://github.com/corekraft/kore/commit/1443bfaf5b4b71003e6a48423dc5337714704bad))
* **factory:** declare the flag capability-line-blocks, off, with its reader ([#7347](https://github.com/corekraft/kore/issues/7347)) ([8f6f896](https://github.com/corekraft/kore/commit/8f6f896fcb0510fcfc06fae5622b6db548b47150))
* **factory:** harness capability backfill --entries prints the capability entries of a domain ([#7566](https://github.com/corekraft/kore/issues/7566)) ([7821ef2](https://github.com/corekraft/kore/commit/7821ef279bdc872b2c2ef4314d2118432cb62416))
* **factory:** read the known capability slugs of each domain ([#7348](https://github.com/corekraft/kore/issues/7348)) ([710de61](https://github.com/corekraft/kore/commit/710de619b28013de49147cbdf155b33b170d1c6b))
* **factory:** render the products table of the context map, unchanged ([#7360](https://github.com/corekraft/kore/issues/7360)) ([0b304ef](https://github.com/corekraft/kore/commit/0b304ef04bd1d7062c7252afca6440df13fbbf24))
* **flag-service:** add is_test_user and the one hour test-user limit ([#6559](https://github.com/corekraft/kore/issues/6559)) ([13aaf2e](https://github.com/corekraft/kore/commit/13aaf2e1c645485f5736e2010352a124e1d6f2a1))
* **flag-service:** add the bucket hash and its vectors file ([#6527](https://github.com/corekraft/kore/issues/6527)) ([f14bf72](https://github.com/corekraft/kore/commit/f14bf72881d7e022987e3a41be38b9ea0e27205e)), closes [#6099](https://github.com/corekraft/kore/issues/6099)
* **flag-service:** add the group audience kind and the 30 day end check ([#6461](https://github.com/corekraft/kore/issues/6461)) ([5cb4daf](https://github.com/corekraft/kore/commit/5cb4dafcdbd87ebeb6ca715ba43f79169f701cbb))
* **flag-service:** add the hold all row, the hold tables and PUT /hold-all ([#6220](https://github.com/corekraft/kore/issues/6220)) ([f1d9db2](https://github.com/corekraft/kore/commit/f1d9db2dbfe0f835eeb57c039f80ac805bd385f6))
* **flag-service:** add the import call for a file flag at stage 0 or 1 ([#6538](https://github.com/corekraft/kore/issues/6538)) ([42b3a17](https://github.com/corekraft/kore/commit/42b3a17f067b4c065de032ac7c85b6fee7660acd))
* **flag-service:** add the migrate job to the workload chart ([#6528](https://github.com/corekraft/kore/issues/6528)) ([7b7188f](https://github.com/corekraft/kore/commit/7b7188fa72c42feb8e1c34414d820225ff60411e))
* **flag-service:** add the pure verdict function for hard rules 1 and 2 ([#6337](https://github.com/corekraft/kore/issues/6337)) ([066e622](https://github.com/corekraft/kore/commit/066e6228dc89784ee0848de8d772413d54c34698)), closes [#6076](https://github.com/corekraft/kore/issues/6076)
* **flag-service:** add the reader role to the three read calls ([#6233](https://github.com/corekraft/kore/issues/6233)) ([4c3b72c](https://github.com/corekraft/kore/commit/4c3b72c412a97aa79edc0ce12f016959801f18d0))
* **flag-service:** add the retry call to the flag service ([#6569](https://github.com/corekraft/kore/issues/6569)) ([8d99f77](https://github.com/corekraft/kore/commit/8d99f77ba84f0ad0ac2616098c50d36b29bc6517))
* **flag-service:** add the sample ratio check of hard rule 3 ([#6566](https://github.com/corekraft/kore/issues/6566)) ([f2ec4fd](https://github.com/corekraft/kore/commit/f2ec4fd12d8611efe39381857785c3fbe557fc53))
* **flag-service:** answer advance and return with the change_id of their row ([#6333](https://github.com/corekraft/kore/issues/6333)) ([0ef6d0e](https://github.com/corekraft/kore/commit/0ef6d0e4f09fdc8ef289d63a5a63048c86e1304e)), closes [#6079](https://github.com/corekraft/kore/issues/6079)
* **flag-service:** answer the audience call with the change id and the subject_ref ([#6383](https://github.com/corekraft/kore/issues/6383)) ([3a13a02](https://github.com/corekraft/kore/commit/3a13a0262fcb0a34730ea85e59aac66d2974d25f))
* **flag-service:** check Keycloak tokens and map each client to a role ([#6428](https://github.com/corekraft/kore/issues/6428)) ([c9607b9](https://github.com/corekraft/kore/commit/c9607b9f690c5b42264d6ddfa103f96e6a4579d8))
* **flag-service:** declare a boolean flag at stage 0 ([#6536](https://github.com/corekraft/kore/issues/6536)) ([39ff3cc](https://github.com/corekraft/kore/commit/39ff3cc9f2d6226429205d0c6672d5772d2aabd5))
* **flag-service:** evaluate the percentage audience in the OFREP read ([#6563](https://github.com/corekraft/kore/issues/6563)) ([71c53c8](https://github.com/corekraft/kore/commit/71c53c8b9e7d9b9f9ff1e58d1c9123073ef8a231))
* **flag-service:** give a boolean flag its one stage in the read and advance ([#6532](https://github.com/corekraft/kore/issues/6532)) ([2dc8ede](https://github.com/corekraft/kore/commit/2dc8edeeb4583b315a29ee18d29f838d6ccaf6c1))
* **flag-service:** let advance reach stage 3 and keep the stage 4 refusal ([#6506](https://github.com/corekraft/kore/issues/6506)) ([a029ce2](https://github.com/corekraft/kore/commit/a029ce2935c354c6ed98226cef463488dadd2068))
* **flag-service:** let stage 4 read on for every caller of a service flag ([#6530](https://github.com/corekraft/kore/issues/6530)) ([e4be88f](https://github.com/corekraft/kore/commit/e4be88ff647a650298b56f909f3e008e3248dddd)), closes [#6101](https://github.com/corekraft/kore/issues/6101)
* **flag-service:** list the read calls as a public contract ([#6287](https://github.com/corekraft/kore/issues/6287)) ([c0e1c01](https://github.com/corekraft/kore/commit/c0e1c01347322b1b95b179763dfd5656d02c18f1))
* **flag-service:** make advance read the confirmed stage record ([#6498](https://github.com/corekraft/kore/issues/6498)) ([0709612](https://github.com/corekraft/kore/commit/070961259ce1325ca7099dc6cf56d9f5ad4f137a))
* **flag-service:** place and release flag and app holds ([#6406](https://github.com/corekraft/kore/issues/6406)) ([f4fd011](https://github.com/corekraft/kore/commit/f4fd01107d8e8a793603420633eb9f51cfddaaac))
* **flag-service:** read a group audience in the OFREP evaluation ([#6484](https://github.com/corekraft/kore/issues/6484)) ([2136dc0](https://github.com/corekraft/kore/commit/2136dc0dcc0fe03b912672f442c5e84cb8847fdf))
* **flag-service:** record each hold all period and count its paused seconds ([#6455](https://github.com/corekraft/kore/issues/6455)) ([222ed23](https://github.com/corekraft/kore/commit/222ed23b39053caba894f1433ef32c3282397b8e)), closes [#6393](https://github.com/corekraft/kore/issues/6393)
* **flag-service:** refuse a stage record whose verdict differs from the ceiling ([#6565](https://github.com/corekraft/kore/issues/6565)) ([6013350](https://github.com/corekraft/kore/commit/60133507e9b21aab49aa09ea5b302e87e991ded3))
* **flag-service:** refuse a stage record with a wrong stage or digest ([#6216](https://github.com/corekraft/kore/issues/6216)) ([2acceff](https://github.com/corekraft/kore/commit/2acceffe6b050702279f209aea9d49015bd1dcb2))
* **flag-service:** refuse advance once a stage counts 7 days ([#6469](https://github.com/corekraft/kore/issues/6469)) ([c0a578d](https://github.com/corekraft/kore/commit/c0a578dcf0d8d2c9461d1ccc1da954e1a4a6c76e))
* **flag-service:** refuse advance under a flag hold or an app hold ([#6438](https://github.com/corekraft/kore/issues/6438)) ([2bd2c32](https://github.com/corekraft/kore/commit/2bd2c32f41dd35c8daf5b4432b6b58ec0de703c0))
* **flag-service:** refuse advance, the audience call and declare under hold all ([#6517](https://github.com/corekraft/kore/issues/6517)) ([5d18885](https://github.com/corekraft/kore/commit/5d1888555545eb26a31c16dab1f077f8c86d9c26))
* **flag-service:** start the stage clock and refuse advance before 24 hours ([#6447](https://github.com/corekraft/kore/issues/6447)) ([43f2ef2](https://github.com/corekraft/kore/commit/43f2ef2d2898e753236afb9bb411b643dfd58cff)), closes [#6097](https://github.com/corekraft/kore/issues/6097)
* **flag-service:** store the digest and the percentage in hold_ceilings ([#6574](https://github.com/corekraft/kore/issues/6574)) ([9ae2184](https://github.com/corekraft/kore/commit/9ae2184d33ba139820b1e1a4bb0f51772752da55)), closes [#6572](https://github.com/corekraft/kore/issues/6572)
* **flag-service:** store the lane name of a hold as stated ([#6522](https://github.com/corekraft/kore/issues/6522)) ([1fe5e35](https://github.com/corekraft/kore/commit/1fe5e3589eb15c47ea303dc9ab3bc2d5286ebd03))
* **flag-service:** store the maximum percentage and accept a percentage in the audience call ([#6476](https://github.com/corekraft/kore/issues/6476)) ([bef3658](https://github.com/corekraft/kore/commit/bef3658d501b398b51c77a6fb51794c817e2e5a1)), closes [#6100](https://github.com/corekraft/kore/issues/6100)
* **flag-service:** store the source and the reference on a stage record ([#6488](https://github.com/corekraft/kore/issues/6488)) ([2b7c458](https://github.com/corekraft/kore/commit/2b7c458d5296aeabf30cf6ba171a835c0b658603)), closes [#6482](https://github.com/corekraft/kore/issues/6482)
* **flagger:** add a chart switch that sets the OTLP endpoint of the flagger ([#7037](https://github.com/corekraft/kore/issues/7037)) ([10545ca](https://github.com/corekraft/kore/commit/10545ca48c51679b0835bf4911ad2e1da202fe7d)), closes [#6900](https://github.com/corekraft/kore/issues/6900)
* **flagger:** add change_id to each row of the history call ([#6834](https://github.com/corekraft/kore/issues/6834)) ([4d2c6a5](https://github.com/corekraft/kore/commit/4d2c6a579d3f0ef94a4263709f1191315e9a3610))
* **flagger:** add the pure ages of the oldest return notice and hold ([#6880](https://github.com/corekraft/kore/issues/6880)) ([2346c9b](https://github.com/corekraft/kore/commit/2346c9b9264c83363ee5a7f2d93b8a51deb9f54d))
* **flagger:** add the view of open return notices and the stage_record_id of a return ([#6874](https://github.com/corekraft/kore/issues/6874)) ([4eaa904](https://github.com/corekraft/kore/commit/4eaa904535dfef7131705ab347dec2515b033cc6))
* **flagger:** close a return notice on an undo or a retry ([#6881](https://github.com/corekraft/kore/issues/6881)) ([c110889](https://github.com/corekraft/kore/commit/c11088937e706025b40b1e14e75be5f21c7689a6))
* **flagger:** count a stage's age without the time under hold all ([#6726](https://github.com/corekraft/kore/issues/6726)) ([13e4e0c](https://github.com/corekraft/kore/commit/13e4e0cd11f9730776c2092baeaecdaaad26bfac))
* **flagger:** declare the API key Secret of the flag service in the resources chart, off by default ([#7137](https://github.com/corekraft/kore/issues/7137)) ([1f0a695](https://github.com/corekraft/kore/commit/1f0a695926034d6e3409ed626e36a20de08ad397))
* **flagger:** export the Micrometer metrics with OTLP and drop the Prometheus endpoint ([#6990](https://github.com/corekraft/kore/issues/6990)) ([8e36ff1](https://github.com/corekraft/kore/commit/8e36ff1d59f9ab1ab43516a64e7fecdb83de88c5)), closes [#6899](https://github.com/corekraft/kore/issues/6899)
* **flagger:** grant app_dml its table rights when the role exists ([#6703](https://github.com/corekraft/kore/issues/6703)) ([72c04f5](https://github.com/corekraft/kore/commit/72c04f52df1372a32c83f12c423a92822cceda27))
* **flagger:** let undo revert a retry ([#6713](https://github.com/corekraft/kore/issues/6713)) ([03b2ee6](https://github.com/corekraft/kore/commit/03b2ee6398db16b1eb767719852e8348bd59ed23)), closes [#6150](https://github.com/corekraft/kore/issues/6150)
* **flagger:** name the failed hard rule in each open return notice ([#7116](https://github.com/corekraft/kore/issues/7116)) ([b63a59d](https://github.com/corekraft/kore/commit/b63a59de98888f90ca7cc2e3f9f08f9bd273cc99))
* **flagger:** purge one subject from the flag service ([#6825](https://github.com/corekraft/kore/issues/6825)) ([5a458f2](https://github.com/corekraft/kore/commit/5a458f23c54c822bd8adefe886002fb56de15fbe))
* **flagger:** refuse a restore under a hold or for a missing or refuted record ([#6626](https://github.com/corekraft/kore/issues/6626)) ([8c5a6e6](https://github.com/corekraft/kore/commit/8c5a6e649bd562d6c6490c488a18cb042be769d3))
* **flagger:** refuse a stage record with no evaluation_errors field ([#6892](https://github.com/corekraft/kore/issues/6892)) ([249be6c](https://github.com/corekraft/kore/commit/249be6cc4bdbd2bb911836e4a736046a8ab37a3a))
* **flagger:** refuse a test user outside local and kore-nonprod ([#6743](https://github.com/corekraft/kore/issues/6743)) ([67de293](https://github.com/corekraft/kore/commit/67de2937f395d7e96ca2ead5359f93aab06f8002))
* **flagger:** register the two age gauges and expose them at the Prometheus endpoint ([#6890](https://github.com/corekraft/kore/issues/6890)) ([4f55fa0](https://github.com/corekraft/kore/commit/4f55fa06abb9001718f578571eb49d7465f1165a))
* **flagger:** set and test the HikariCP pool values ([#6591](https://github.com/corekraft/kore/issues/6591)) ([5b76c9c](https://github.com/corekraft/kore/commit/5b76c9cda141458f45980176a7916460580be629))
* **flagger:** undo an audience change and refuse the undo of a return ([#6684](https://github.com/corekraft/kore/issues/6684)) ([c8ee547](https://github.com/corekraft/kore/commit/c8ee54722ea9feffe77ad185c37e6f64a11d871c))
* **flag:** open the retirement ticket for a flag at stage 4 ([#7035](https://github.com/corekraft/kore/issues/7035)) ([2431611](https://github.com/corekraft/kore/commit/2431611469c736183986dafee2c79713c9c3f8fd))
* **flags:** declare applied-revision-header, off in nonprod and prod ([#6246](https://github.com/corekraft/kore/issues/6246)) ([204a782](https://github.com/corekraft/kore/commit/204a78277fafd57e263a23634c3313785453f5fc))
* **harness:** accept pattern none for a diff only under tools/harness with a Reason ([#6889](https://github.com/corekraft/kore/issues/6889)) ([852bab6](https://github.com/corekraft/kore/commit/852bab6383a71eb7ba28b08a9286b2212d77616c)), closes [#6877](https://github.com/corekraft/kore/issues/6877)
* **harness:** add flag app advance and flag app return ([#6835](https://github.com/corekraft/kore/issues/6835)) ([e2a3353](https://github.com/corekraft/kore/commit/e2a33531e94e378538a9ba9071a364d08433e99f))
* **harness:** add flag app hold and flag app resume ([#6851](https://github.com/corekraft/kore/issues/6851)) ([41d86ee](https://github.com/corekraft/kore/commit/41d86ee0365c996750664ea4043314f84071bde7))
* **harness:** add flag app sync-events to write a missing stage event ([#6871](https://github.com/corekraft/kore/issues/6871)) ([f0855d4](https://github.com/corekraft/kore/commit/f0855d451a3f3dedd3a9384b76fe80b5fb326223))
* **harness:** add followFlag, the return, would return and stage clock step of one flag ([#7090](https://github.com/corekraft/kore/issues/7090)) ([b99ca17](https://github.com/corekraft/kore/commit/b99ca177283804e9ce8b2ceec34f041775a2226e))
* **harness:** add recordStageEvent, the one ledger write after a stage change of flag app ([#6763](https://github.com/corekraft/kore/issues/6763)) ([2792ab2](https://github.com/corekraft/kore/commit/2792ab20a591a73c7b18c9066c32bac4ee363fa1))
* **harness:** add returnOnNotice, the uncalled decision for an open return notice ([#6949](https://github.com/corekraft/kore/issues/6949)) ([8256cb3](https://github.com/corekraft/kore/commit/8256cb36c5a9ae3b8ca572698ed5bb5349a33c2d))
* **harness:** add runFollow, the function that follows the open notices and series of an app ([#7097](https://github.com/corekraft/kore/issues/7097)) ([d03cca7](https://github.com/corekraft/kore/commit/d03cca7a74671cc15ae7771bf41e5be10e1b65f3))
* **harness:** add the command flag app restore ([#6827](https://github.com/corekraft/kore/issues/6827)) ([f25e048](https://github.com/corekraft/kore/commit/f25e048a623fd017e4c65013291e2ee7024545dc))
* **harness:** add the command flag app retry ([#6855](https://github.com/corekraft/kore/issues/6855)) ([87fa38a](https://github.com/corekraft/kore/commit/87fa38aebba081e119d127981ce4b6bd8db0ac6e))
* **harness:** add the flag app audience command ([#6424](https://github.com/corekraft/kore/issues/6424)) ([7ef621e](https://github.com/corekraft/kore/commit/7ef621e8d598d8f17e2977da9f7b65ad793c55e3))
* **harness:** add the function runNotices of flag app notices that mirrors open return notices ([#7051](https://github.com/corekraft/kore/issues/7051)) ([211ff8e](https://github.com/corekraft/kore/commit/211ff8ef5997da9f123dbe6d7a1a47bda1735531))
* **harness:** add the function that mirrors a return notice to its rollout ticket ([#6885](https://github.com/corekraft/kore/issues/6885)) ([32248c5](https://github.com/corekraft/kore/commit/32248c56438c7d48e7f7bbe4519f00c9a113532f))
* **harness:** add the gh adapter for rollout ticket comments ([#6945](https://github.com/corekraft/kore/issues/6945)) ([02e412d](https://github.com/corekraft/kore/commit/02e412de0d06b8cc2a323cbe2a0714ac204295dc))
* **harness:** add the gh adapter of the stage clock tickets ([#7030](https://github.com/corekraft/kore/issues/7030)) ([de9bc79](https://github.com/corekraft/kore/commit/de9bc7957613daddb1215bc10b567f3b11f5bc7e))
* **harness:** add the harness command flag app hold-sync ([#6830](https://github.com/corekraft/kore/issues/6830)) ([45177da](https://github.com/corekraft/kore/commit/45177daf8b6113962c5604b7deae66728af10d73))
* **harness:** add the harness command flag app stage-record ([#6878](https://github.com/corekraft/kore/issues/6878)) ([d1ba992](https://github.com/corekraft/kore/commit/d1ba992c91e4c892b341aed9f68352bfdfdbfa82))
* **harness:** add the harness command flag app undo ([#6853](https://github.com/corekraft/kore/issues/6853)) ([5b9a4c1](https://github.com/corekraft/kore/commit/5b9a4c1ca86ff8ea6c7e81f45e881e7bfa453f18))
* **harness:** add the hold-sync loop that runs flag app hold-sync each minute ([#6852](https://github.com/corekraft/kore/issues/6852)) ([a60ac54](https://github.com/corekraft/kore/commit/a60ac54442987d927ffea9155903d53b95d79056))
* **harness:** add the option stage-record-id to flag app return ([#6895](https://github.com/corekraft/kore/issues/6895)) ([3929626](https://github.com/corekraft/kore/commit/392962611a81093dabf49d237266ade3840df57c))
* **harness:** add the parser of the options and the series file of flag app follow ([#7028](https://github.com/corekraft/kore/issues/7028)) ([6d8c5a2](https://github.com/corekraft/kore/commit/6d8c5a26981be400d4eb76e599e3616efe9f335d)), closes [#7020](https://github.com/corekraft/kore/issues/7020)
* **harness:** add the return call and the output line of one flag app follow action ([#7029](https://github.com/corekraft/kore/issues/7029)) ([f7badd2](https://github.com/corekraft/kore/commit/f7badd2e5e80aa60b053838087ec5cb4745b68b5))
* **harness:** add the rule that decides when to open the 7 day stage clock ticket ([#6872](https://github.com/corekraft/kore/issues/6872)) ([94290f7](https://github.com/corekraft/kore/commit/94290f74fee65a4a11cbd5070a3ae8dafdcd39a1))
* **harness:** add the rules that refuse a commit with an unlisted identity ([#7146](https://github.com/corekraft/kore/issues/7146)) ([8a54935](https://github.com/corekraft/kore/commit/8a54935284343010e8501105ba339f6b40223a63))
* **harness:** add the state helpers of flag app follow and export stageClockGhOf ([#7067](https://github.com/corekraft/kore/issues/7067)) ([3b00d6a](https://github.com/corekraft/kore/commit/3b00d6a2fd93bd34fc7f9b3f7b5ba81e3b377dbb))
* **harness:** add the three hard rules module ([#6727](https://github.com/corekraft/kore/issues/6727)) ([14c3f1b](https://github.com/corekraft/kore/commit/14c3f1b2a7b2b43974340c635c95a3ac93add97c))
* **harness:** count a dispatch-only workflow file as tooling ([#6745](https://github.com/corekraft/kore/issues/6745)) ([77dc561](https://github.com/corekraft/kore/commit/77dc561c558f8bd55619be150a394a962c735a06))
* **harness:** export the follow command names from the flag barrel ([#7036](https://github.com/corekraft/kore/issues/7036)) ([667303c](https://github.com/corekraft/kore/commit/667303c0fd402ef2b399e6c0c5d8d8f9357eee66))
* **harness:** harness secret scan reports secret values in ledger and evidence files, in audit mode ([#6339](https://github.com/corekraft/kore/issues/6339)) ([07f7078](https://github.com/corekraft/kore/commit/07f707872cb333aaab0ab0725afdab69f8393a33))
* **harness:** let the images job sign once, from a pinned app-images call on push to main ([#7180](https://github.com/corekraft/kore/issues/7180)) ([07db3e1](https://github.com/corekraft/kore/commit/07db3e1cd415cf4aed2a2fb49ebeaced2e3e2b60))
* **harness:** move the harness from the old tier labels to the horizon tier labels ([#6361](https://github.com/corekraft/kore/issues/6361)) ([#6371](https://github.com/corekraft/kore/issues/6371)) ([3744104](https://github.com/corekraft/kore/commit/3744104af5507557a69c8f9862cca7c63770f5b8))
* **harness:** stop the rollout read at a read cap and at a held commit ([#5067](https://github.com/corekraft/kore/issues/5067)) ([083509f](https://github.com/corekraft/kore/commit/083509f78dbd8b5c63a888de58e8f6bac0e72b45))
* **harness:** turn app-delivery-bump-checklist on in nonprod under the owner-main order ([#6655](https://github.com/corekraft/kore/issues/6655)) ([1a55970](https://github.com/corekraft/kore/commit/1a55970a0858374a5ce429b12b07660e0c9672b1))
* **harness:** wire flag app follow into its command table, option and help ([#7111](https://github.com/corekraft/kore/issues/7111)) ([6cd5bd1](https://github.com/corekraft/kore/commit/6cd5bd1d0d669f9501a4191beeaadb09826f92d1))
* **harness:** wire flag app notices into its command table, option and help ([#7063](https://github.com/corekraft/kore/issues/7063)) ([5795a79](https://github.com/corekraft/kore/commit/5795a79734378c7da2892257109023d27970c1de))
* **identity:** add the closed lists of reach and caller and a pure check of the access field ([#6989](https://github.com/corekraft/kore/issues/6989)) ([c0a57f0](https://github.com/corekraft/kore/commit/c0a57f005c7efd1292a51c377169f68651e4c322))
* **identity:** add the scopes and the hand-written grants of a component and the decision of one call ([#7048](https://github.com/corekraft/kore/issues/7048)) ([0662737](https://github.com/corekraft/kore/commit/066273783f290c4ed36da42737bc9c0ad4e584b4))
* **identity:** an agent role may be a caller of a grant ([#7437](https://github.com/corekraft/kore/issues/7437)) ([594fa15](https://github.com/corekraft/kore/commit/594fa15bb8fc4b43255d79663f42c77e2d31f6ad))
* **identity:** the approval policy rules of Grants and the store of policies ([#7069](https://github.com/corekraft/kore/issues/7069)) ([5e754a5](https://github.com/corekraft/kore/commit/5e754a5e3391464fc29d0b3d967b36b9d65eb925))
* **identity:** the check of a token that an agent got by token exchange ([#7202](https://github.com/corekraft/kore/issues/7202)) ([a0d01e1](https://github.com/corekraft/kore/commit/a0d01e1795929aec5cb7de8fda3bfe238817b662))
* **identity:** the client id and the client requests of each agent role ([#7195](https://github.com/corekraft/kore/issues/7195)) ([539b43e](https://github.com/corekraft/kore/commit/539b43ebfefa3128f1b8af76a7938210224ef979)), closes [#7189](https://github.com/corekraft/kore/issues/7189)
* **identity:** the empty Grants app with its build and its test task ([#7053](https://github.com/corekraft/kore/issues/7053)) ([83a0e70](https://github.com/corekraft/kore/commit/83a0e702f4a44927b1e1cfcf32adb5fc795f9298))
* **identity:** the Grants service creates, reads, lists and removes a grant request ([#7101](https://github.com/corekraft/kore/issues/7101)) ([6ac4519](https://github.com/corekraft/kore/commit/6ac4519f2522b19ebd87075be4b458af4475ba30))
* **identity:** the Grants service decides, revokes and expires a grant request ([#7118](https://github.com/corekraft/kore/issues/7118)) ([cb24ee2](https://github.com/corekraft/kore/commit/cb24ee2b58688f51dc3701409f712aeefc224a38)), closes [#6940](https://github.com/corekraft/kore/issues/6940)
* **identity:** the HTTP endpoints for decisions, revoke and grants of Grants ([#7130](https://github.com/corekraft/kore/issues/7130)) ([5fe59f7](https://github.com/corekraft/kore/commit/5fe59f72ffe984a21d5c221027d96f2ef904bdb8))
* **identity:** the HTTP endpoints of the approval policies of Grants ([#7129](https://github.com/corekraft/kore/issues/7129)) ([f665544](https://github.com/corekraft/kore/commit/f665544abaad9f1539708731f56e6ca04965cbfe)), closes [#7124](https://github.com/corekraft/kore/issues/7124)
* **identity:** the HTTP endpoints of the grant requests of Grants ([#7117](https://github.com/corekraft/kore/issues/7117)) ([d185a25](https://github.com/corekraft/kore/commit/d185a254e10219d40cc1d53a1cbe2badd1746099))
* **identity:** the identity clients that the records declare ([#7068](https://github.com/corekraft/kore/issues/7068)) ([9161531](https://github.com/corekraft/kore/commit/9161531d41f8ae98b0384a7f20b660f7f2dcacd8)), closes [#6922](https://github.com/corekraft/kore/issues/6922)
* **identity:** the life of a grant request: the expiry after 14 days and the plan of its notices ([#7071](https://github.com/corekraft/kore/issues/7071)) ([ccaadbf](https://github.com/corekraft/kore/commit/ccaadbf97800d6aca914d79481098a6a7b0708c6))
* **identity:** the OpenAPI document of Grants, part one: the grant requests ([#7015](https://github.com/corekraft/kore/issues/7015)) ([3952eab](https://github.com/corekraft/kore/commit/3952eab1f5ef6d145059d3c33de91556ec6e3f82))
* **identity:** the OpenAPI document of Grants, part one: the grant requests ([#7070](https://github.com/corekraft/kore/issues/7070)) ([c012ef9](https://github.com/corekraft/kore/commit/c012ef9be26b7365c25b28559ecc4f8a41b44251))
* **identity:** the OpenAPI document of Grants, part two: decisions, grants and approval policies ([#7105](https://github.com/corekraft/kore/issues/7105)) ([c397a05](https://github.com/corekraft/kore/commit/c397a054ea02acf93118025d254f2a8c4f2e151b))
* **identity:** the port that applies a grant to the identity provider, with a recording fake ([#7092](https://github.com/corekraft/kore/issues/7092)) ([c1779e8](https://github.com/corekraft/kore/commit/c1779e82730181a9bb983c00389a0f61950aba83))
* **identity:** the Postgres store of Grants behind the GrantStore interface ([#7175](https://github.com/corekraft/kore/issues/7175)) ([7e70ad3](https://github.com/corekraft/kore/commit/7e70ad37d302bb75115d33f7a5d5d69c6ca52157))
* **identity:** the pure function that turns a request for a named client into a client ([#7151](https://github.com/corekraft/kore/issues/7151)) ([36573cc](https://github.com/corekraft/kore/commit/36573cc181b617e8b4f68e0c0356cc5fd98eb697))
* **identity:** the pure token check of issuer, audience, expiry and scope ([#7007](https://github.com/corekraft/kore/issues/7007)) ([f40acd0](https://github.com/corekraft/kore/commit/f40acd09603c70cf7123975e4d809c6f85888016))
* **images:** add the images caller for Undercurrent, behind undercurrent-images, off ([#7169](https://github.com/corekraft/kore/issues/7169)) ([bf17239](https://github.com/corekraft/kore/commit/bf17239a301ac0b775bafe720b0989e3b0953736))
* **images:** app-images reads images.json from a folder the caller names ([#7087](https://github.com/corekraft/kore/issues/7087)) ([a5994cb](https://github.com/corekraft/kore/commit/a5994cb666aeea05ce602c34f1c81be04e163884))
* **images:** app-images takes an image namespace whose default keeps every caller unchanged ([#7153](https://github.com/corekraft/kore/issues/7153)) ([e2f6bc2](https://github.com/corekraft/kore/commit/e2f6bc2ea7688d545e2f39cc6651d06ab6f82710))
* **images:** turn undercurrent-images on in nonprod only ([#7438](https://github.com/corekraft/kore/issues/7438)) ([b7ec6cb](https://github.com/corekraft/kore/commit/b7ec6cb6e416168e5e7e6f35ffde9d6cf3c12f24))
* **judge:** add the app gate function and the flag catalog gates field ([#6635](https://github.com/corekraft/kore/issues/6635)) ([c393426](https://github.com/corekraft/kore/commit/c393426e96bd5e6c2b9c230c20ace6693dfc6464))
* **judge:** fill the service flag key from each bump pull request ([#6218](https://github.com/corekraft/kore/issues/6218)) ([f4298d3](https://github.com/corekraft/kore/commit/f4298d359a5d3f477921c6497afbfe3a4e2d5157))
* **kore-api:** add a reader of one file of a signed release with crane ([#7203](https://github.com/corekraft/kore/issues/7203)) ([38e2215](https://github.com/corekraft/kore/commit/38e2215b915a42935e8bbe4081af73227fc7c3d7))
* **kore-api:** add a store of attachment records over an SQL client ([#7538](https://github.com/corekraft/kore/issues/7538)) ([bd5383f](https://github.com/corekraft/kore/commit/bd5383fbe8f8e7d97d590cde79ec02fd3077fbd8))
* **kore-api:** add an async record store beside the sync one ([#7431](https://github.com/corekraft/kore/issues/7431)) ([b109360](https://github.com/corekraft/kore/commit/b10936005d453e758def82314c3014c85a395b66))
* **kore-api:** add one gate that runs the attachment deploy step for kore app up ([#7365](https://github.com/corekraft/kore/issues/7365)) ([9f239d5](https://github.com/corekraft/kore/commit/9f239d5f9af1b3e3b9855d35f9d1bdc95512d1bb))
* **kore-api:** add the attachment record with its four states and its allowed moves ([#7149](https://github.com/corekraft/kore/issues/7149)) ([df5ed08](https://github.com/corekraft/kore/commit/df5ed086703c1250791f2d05bae1bd0d9be50e99))
* **kore-api:** add the credential port with overlap and revoke ([#7144](https://github.com/corekraft/kore/issues/7144)) ([177c50c](https://github.com/corekraft/kore/commit/177c50cbb8f198e06fdb8c9a5ca0eb9b76531654))
* **kore-api:** add the function behind kore service status ([#7159](https://github.com/corekraft/kore/issues/7159)) ([7a43baf](https://github.com/corekraft/kore/commit/7a43bafbf1ad3253cf9aad20f083ea21ea406828))
* **kore-api:** add the helpers that both pushed adapters share ([#7173](https://github.com/corekraft/kore/issues/7173)) ([c028a45](https://github.com/corekraft/kore/commit/c028a45d018a7ed322e1a97b057387b79bf667ad))
* **kore-api:** add the HTTP transport that posts one attachment request ([#7201](https://github.com/corekraft/kore/issues/7201)) ([811c1ba](https://github.com/corekraft/kore/commit/811c1ba0954fd22e8080b549a0cffb4a085a2850))
* **kore-api:** add the pushed adapter for the flag service ([#7187](https://github.com/corekraft/kore/issues/7187)) ([1630d46](https://github.com/corekraft/kore/commit/1630d46f04bb5fcf41cfe31487950d4d88077d24))
* **kore-api:** add the pushed adapter for Undercurrent ([#7177](https://github.com/corekraft/kore/issues/7177)) ([3b5acf2](https://github.com/corekraft/kore/commit/3b5acf2e3098203cae252607e5a28dc1b04673a5))
* **kore-api:** add the record store interface and an in-memory store ([#7154](https://github.com/corekraft/kore/issues/7154)) ([3db3976](https://github.com/corekraft/kore/commit/3db3976e6d9c0cba257e23128b44c5de3de1a605))
* **kore-api:** answer an attachment request at once from one product adapter ([#7158](https://github.com/corekraft/kore/issues/7158)) ([3f64364](https://github.com/corekraft/kore/commit/3f64364765ae565cb840dc933ef0aa800fb7b76d))
* **kore-api:** attach each request of a service in the deploy step behind the flag ([#7174](https://github.com/corekraft/kore/issues/7174)) ([d39e41f](https://github.com/corekraft/kore/commit/d39e41f69c5bc85145f640e86cdf7fc378ac6343))
* **kore-api:** decide a deploy from the answers of the products ([#7170](https://github.com/corekraft/kore/issues/7170)) ([7bd7e7b](https://github.com/corekraft/kore/commit/7bd7e7bd67f4cd78ef4e13bf694358ac9e79a402))
* **kore-api:** declare the flag kore-api-attachment, off, in each environment ([#7167](https://github.com/corekraft/kore/issues/7167)) ([81f49ac](https://github.com/corekraft/kore/commit/81f49ac8d8475258f75a82fde2953611b9d35c24))
* **kore-api:** declare the member kinds and the intake of each product ([#7143](https://github.com/corekraft/kore/issues/7143)) ([d68c8d9](https://github.com/corekraft/kore/commit/d68c8d9728eaa7074d771bbbe69c67542f02545f)), closes [#6951](https://github.com/corekraft/kore/issues/6951)
* **kore-api:** export the flag name of attachment from the barrel ([#7537](https://github.com/corekraft/kore/issues/7537)) ([5bdd2b8](https://github.com/corekraft/kore/commit/5bdd2b897942b732aaa62a92ff0c68bfa84fb41c))
* **kore-api:** let the retry finish a withdrawal that waits ([#7171](https://github.com/corekraft/kore/issues/7171)) ([2ec7ef8](https://github.com/corekraft/kore/commit/2ec7ef89c444dff5b69e8a13e8777de34e54ea28))
* **kore-api:** list the known domain slugs from the domain folders ([#7351](https://github.com/corekraft/kore/issues/7351)) ([7877c30](https://github.com/corekraft/kore/commit/7877c30086f5942748771519d1f73715fe75f245))
* **kore-api:** list the status rows of a service ([#7155](https://github.com/corekraft/kore/issues/7155)) ([ab2662d](https://github.com/corekraft/kore/commit/ab2662dceb8899c16332b894695509d7b4addaa6))
* **kore-api:** list what left the app record ([#7018](https://github.com/corekraft/kore/issues/7018)) ([d70eaa2](https://github.com/corekraft/kore/commit/d70eaa26da266223ac48b1abda32e920679fa4f7))
* **kore-api:** read flags.yaml from the signed release ([#7017](https://github.com/corekraft/kore/issues/7017)) ([bfe1fd2](https://github.com/corekraft/kore/commit/bfe1fd22e537af1742e9791a92871c3c2b973cfa)), closes [#6968](https://github.com/corekraft/kore/issues/6968)
* **kore-api:** read the attachment requests of a service from its app record ([#7152](https://github.com/corekraft/kore/issues/7152)) ([148e120](https://github.com/corekraft/kore/commit/148e120ad824e564853fcf209f7f693bb0d67aa7)), closes [#6959](https://github.com/corekraft/kore/issues/6959)
* **kore-api:** read the flag kore-api-attachment from the environment features ([#7019](https://github.com/corekraft/kore/issues/7019)) ([e5eb824](https://github.com/corekraft/kore/commit/e5eb8249b3e07492feed976efcf6014b1e0ef1e1))
* **kore-api:** report a rendered attachment as an answer ([#7184](https://github.com/corekraft/kore/issues/7184)) ([d191b18](https://github.com/corekraft/kore/commit/d191b187b08f122bd5895fd8f1a98348b84339f8))
* **kore-api:** retry each pending attachment ([#7166](https://github.com/corekraft/kore/issues/7166)) ([d1b3168](https://github.com/corekraft/kore/commit/d1b3168ea020d18e6f5958343fc4c55bc328d7a7))
* **kore-api:** revoke the credential when a withdrawal succeeds ([#7172](https://github.com/corekraft/kore/issues/7172)) ([8ec49a6](https://github.com/corekraft/kore/commit/8ec49a6b6620da5a55023f9955e9dffc0e055178))
* **kore-api:** run the attachment deploy step for one service and environment ([#7200](https://github.com/corekraft/kore/issues/7200)) ([3bfc784](https://github.com/corekraft/kore/commit/3bfc784b83c3c5890d89ae06efac42f0bb9dae6d))
* **kore-api:** the Service record accepts an optional domain slug ([#7357](https://github.com/corekraft/kore/issues/7357)) ([0d1a44f](https://github.com/corekraft/kore/commit/0d1a44f700bb5b736b205bfb6602d589a5c6913c))
* **kore-api:** withdraw each attachment of one member ([#7165](https://github.com/corekraft/kore/issues/7165)) ([770c2de](https://github.com/corekraft/kore/commit/770c2de8a46cd7c8a6095c7c10d30bcee9594511))
* **kore:** a record-reset marker lets platform up write the version record from an older commit, behind `platform-up-version-fence` ([#7093](https://github.com/corekraft/kore/issues/7093)) ([14ac758](https://github.com/corekraft/kore/commit/14ac7583ac75ef8af632b02c38c9d7a0c7d65b2a))
* **kore:** accept an optional envSecrets list on the Service record behind service-secrets-field ([#6239](https://github.com/corekraft/kore/issues/6239)) ([55bbeae](https://github.com/corekraft/kore/commit/55bbeaec35d412912bfc9fa28d8051b0c0825edf))
* **kore:** add four bump checklist items behind app-delivery-bump-checklist ([#6389](https://github.com/corekraft/kore/issues/6389)) ([8b4037e](https://github.com/corekraft/kore/commit/8b4037e261cfeae22f559052f1dffe54dd8e97ce))
* **kore:** add kore platform fetch-charts, the one online step for the chart cache ([#6497](https://github.com/corekraft/kore/issues/6497)) ([ebe29aa](https://github.com/corekraft/kore/commit/ebe29aabfc6d1b84da27ae189fcd0fa60bd45d96))
* **kore:** add signer, attested repository and version checks to the bump checklist ([#6404](https://github.com/corekraft/kore/issues/6404)) ([7916f73](https://github.com/corekraft/kore/commit/7916f73760396bdedcee2bc3442160e61eb96814))
* **kore:** add the cosign signature adapter for the signature-and-attestations checklist item behind app-delivery-bump-checklist ([#6467](https://github.com/corekraft/kore/issues/6467)) ([a426ae7](https://github.com/corekraft/kore/commit/a426ae7d3f9f33e6f3680d20fe9f61fec20705f2))
* **kore:** add the crane registry adapter and its checklist tool helper behind app-delivery-bump-checklist ([#6427](https://github.com/corekraft/kore/issues/6427)) ([2c5253e](https://github.com/corekraft/kore/commit/2c5253e0b9627921ea283a7b3f4b929c600fade1))
* **kore:** add the keychain read helper behind keychain-secret-read ([#6315](https://github.com/corekraft/kore/issues/6315)) ([a58987f](https://github.com/corekraft/kore/commit/a58987f0d784e439fbac23637c11622f65e388e3))
* **kore:** add the queue flag app-delivery-queue, off in every overlay ([#6542](https://github.com/corekraft/kore/issues/6542)) ([2707360](https://github.com/corekraft/kore/commit/270736068fac4e413a9d5e3f15b9c13078f365d3))
* **kore:** add the revert watch flag app-delivery-revert, off in every overlay ([#6480](https://github.com/corekraft/kore/issues/6480)) ([37fa18c](https://github.com/corekraft/kore/commit/37fa18c9e0cb9191655b0581f12154b5b6f97db5))
* **kore:** add the revert window, 15 minutes by default and never lowered, behind app-delivery-revert ([#6494](https://github.com/corekraft/kore/issues/6494)) ([9b7b512](https://github.com/corekraft/kore/commit/9b7b512629c1cb297b85f216df313ad7474ed89d)), closes [#1577](https://github.com/corekraft/kore/issues/1577)
* **kore:** add the signature, attestation and registry checks to the bump checklist ([#6407](https://github.com/corekraft/kore/issues/6407)) ([feab8d5](https://github.com/corekraft/kore/commit/feab8d58d8fda3d559dc5bae2a6eccf3ff96966b))
* **kore:** add the version fence compare path ([#6327](https://github.com/corekraft/kore/issues/6327)) ([68b2224](https://github.com/corekraft/kore/commit/68b2224ae5931944ae06a4f7514d4f275b577079))
* **kore:** add the version fence read path that reads the recorded commit ([#6442](https://github.com/corekraft/kore/issues/6442)) ([c09941a](https://github.com/corekraft/kore/commit/c09941a356089d1eaf63cf3d12127aa540ae8de7))
* **kore:** add the weekly drill adapters ([#6316](https://github.com/corekraft/kore/issues/6316)) ([237cb39](https://github.com/corekraft/kore/commit/237cb3953e1d4e9aafb7c2ca12ce01acf89bdd12))
* **kore:** call the attachment gate from kore app up behind the flag ([#7546](https://github.com/corekraft/kore/issues/7546)) ([fad052e](https://github.com/corekraft/kore/commit/fad052ecb83a912e7ec9d9548ebb2f4bbc7a35e6))
* **kore:** check a revert target against the digests that ran, were verified and are not rejected ([#6495](https://github.com/corekraft/kore/issues/6495)) ([05162bd](https://github.com/corekraft/kore/commit/05162bd732de9bbcefa6604d3094571ad4eb1e7f))
* **kore:** claim the canary database beside Keycloak's in the backup list, behind database-backups ([#6298](https://github.com/corekraft/kore/issues/6298)) ([1333b38](https://github.com/corekraft/kore/commit/1333b3836e5dc1e45b6705e196f43096156e9dd9))
* **kore:** decide the revert watch from the Application status and the revert window, behind app-delivery-revert ([#6507](https://github.com/corekraft/kore/issues/6507)) ([72c10d2](https://github.com/corekraft/kore/commit/72c10d295a17172fa89b32e2f241e73493dbdcfb))
* **kore:** declare backup-request-hook, off in each overlay ([#6687](https://github.com/corekraft/kore/issues/6687)) ([dff53a6](https://github.com/corekraft/kore/commit/dff53a6a05131524f633d5cd2a02df601122271b))
* **kore:** declare platform-up-version-fence, off in each overlay ([#6319](https://github.com/corekraft/kore/issues/6319)) ([5346f90](https://github.com/corekraft/kore/commit/5346f9092e6167d0ad391e769e6250bb0bb3aa03)), closes [#6280](https://github.com/corekraft/kore/issues/6280)
* **kore:** gate the bump checklist behind app-delivery-bump-checklist ([#6295](https://github.com/corekraft/kore/issues/6295)) ([c33e069](https://github.com/corekraft/kore/commit/c33e069d0d68c1becb757c33e8863ef5629c1579))
* **kore:** hold a tenant sync until the Kore API database restore ends, behind kore-api-restore-gate ([#6997](https://github.com/corekraft/kore/issues/6997)) ([ee8799d](https://github.com/corekraft/kore/commit/ee8799d4bab595f3433dfe52c5c9617656713aa9))
* **kore:** merge a bump through the judge when every checklist item passes ([#6417](https://github.com/corekraft/kore/issues/6417)) ([c713495](https://github.com/corekraft/kore/commit/c71349566236ac7450ed8a36358ce9079497eb22))
* **kore:** pass the applied revision to kore-platform-config behind a flag ([#6294](https://github.com/corekraft/kore/issues/6294)) ([2205347](https://github.com/corekraft/kore/commit/22053475739873790aaa434fbf3226a76ffb1c18))
* **kore:** platform up refuses an empty managed target and names the Ansible step, behind a flag ([#6321](https://github.com/corekraft/kore/issues/6321)) ([44a4385](https://github.com/corekraft/kore/commit/44a43851ef1dc79e7e892843c3d98635d2b5f043))
* **kore:** platform up writes the version record after a good run, behind platform-up-version-fence ([#7073](https://github.com/corekraft/kore/issues/7073)) ([4bef040](https://github.com/corekraft/kore/commit/4bef040b020fe671ba74a297bb010f21ad306ec4))
* **kore:** read the commit, tag and lock digests of a platform up run ([#7057](https://github.com/corekraft/kore/issues/7057)) ([8a15dd7](https://github.com/corekraft/kore/commit/8a15dd758ff54dc606a7e41a98ead2285050cfab))
* **kore:** record the third-party chart lock and verify cached archives against it ([#6477](https://github.com/corekraft/kore/issues/6477)) ([acb0553](https://github.com/corekraft/kore/commit/acb0553be1fccf6a0aa8d765fac92e9692579716))
* **kore:** refuse a backup watcher Job template with no service account or unpinned image ([#7061](https://github.com/corekraft/kore/issues/7061)) ([5e3c6f2](https://github.com/corekraft/kore/commit/5e3c6f2b96ebe7b9c2e27d5fddaa154827b6ac6b))
* **kore:** refuse platform up from an older commit behind the version fence flag ([#6679](https://github.com/corekraft/kore/issues/6679)) ([f551cfd](https://github.com/corekraft/kore/commit/f551cfdc5b50ae8685ded3f59f96b9735bd0fa06))
* **kore:** register kore service status behind the flag kore-api-attachment ([#7181](https://github.com/corekraft/kore/issues/7181)) ([650bae7](https://github.com/corekraft/kore/commit/650bae76bab58c1853bf2da86d9e47a55696c51d))
* **kore:** render an ExternalSecret for each envSecrets entry behind golden-path-service-env-secrets ([#6247](https://github.com/corekraft/kore/issues/6247)) ([4afb892](https://github.com/corekraft/kore/commit/4afb89263c2260d74885eb82b308e9622f4ad548))
* **kore:** scan platform charts for provider names behind platform-chart-portability ([#6277](https://github.com/corekraft/kore/issues/6277)) ([6f8eb95](https://github.com/corekraft/kore/commit/6f8eb9515e78fbf1132798450f1bc8fe2534025e))
* **kore:** serve the probes of the backup request watcher and beat once per pass ([#6868](https://github.com/corekraft/kore/issues/6868)) ([dc8f640](https://github.com/corekraft/kore/commit/dc8f640b0203f27b084003715fdad0f898afdfb3))
* **kore:** turn the observability-record-filter flag on in nonprod ([#6234](https://github.com/corekraft/kore/issues/6234)) ([6402d48](https://github.com/corekraft/kore/commit/6402d48634061e9a6b62f0cf59d0afb73aaafd2a)), closes [#6212](https://github.com/corekraft/kore/issues/6212)
* **kore:** write the cluster version record after a good platform up, piece A ([#6999](https://github.com/corekraft/kore/issues/6999)) ([272383b](https://github.com/corekraft/kore/commit/272383b7b5bded14504b6e5ff9b507a8fba68954))
* **kore:** write the release digests of a complete lock set behind argocd-core-sync-waves ([#6297](https://github.com/corekraft/kore/issues/6297)) ([2d530ce](https://github.com/corekraft/kore/commit/2d530ce982708f94fd9f1b7e7f43a41c0468c073))
* **kotlin-bff:** add the breaker to the app flag wrapper ([#6388](https://github.com/corekraft/kore/issues/6388)) ([d1368a4](https://github.com/corekraft/kore/commit/d1368a4ebb70fc8d1005b4f041fda3795c466c8f))
* **kotlin-bff:** add the health state to the app wrapper ([#6429](https://github.com/corekraft/kore/issues/6429)) ([113b230](https://github.com/corekraft/kore/commit/113b23002406aedeb324ade05e068df65018fac3))
* **kotlin-bff:** cap the app flag map at 10 000 entries ([#6329](https://github.com/corekraft/kore/issues/6329)) ([db10593](https://github.com/corekraft/kore/commit/db1059317321efd4460f654fa88483e187a6026c))
* **kotlin-bff:** show the app flag wrapper's health state in readiness ([#6483](https://github.com/corekraft/kore/issues/6483)) ([44ef318](https://github.com/corekraft/kore/commit/44ef318921cce319080a27c0444bc3312f974a9a))
* **ledger:** gate the stage ledger copy on its own flag ledger-offsite-copy ([#6616](https://github.com/corekraft/kore/issues/6616)) ([96a4434](https://github.com/corekraft/kore/commit/96a443402642d43e5a60cae3929b9b76d7673414))
* **name-serving:** check listener-set hostnames in the hostname constraint ([#6318](https://github.com/corekraft/kore/issues/6318)) ([b9a9b0d](https://github.com/corekraft/kore/commit/b9a9b0dffb8f4683a399fea24095704077eeff2b))
* **name-serving:** refuse reserved names and fail closed in the hostname constraint ([#6641](https://github.com/corekraft/kore/issues/6641)) ([3c49455](https://github.com/corekraft/kore/commit/3c4945576ce425343a6d1c4fbd31b03aa45085cf))
* **name-serving:** render one public ACME certificate behind acme-one-certificate, feature-flagged ([#6525](https://github.com/corekraft/kore/issues/6525)) ([c56619d](https://github.com/corekraft/kore/commit/c56619d8b391a7b70d5275c7cc69469ae7784c0f))
* **observability:** alert on a flag service return notice open over an hour and on a hold older than seven days ([#7125](https://github.com/corekraft/kore/issues/7125)) ([70ba89e](https://github.com/corekraft/kore/commit/70ba89e0ba393435ed19be3624823a4dd6e833cb))
* **openbao:** add the memory-only seal values for OpenBao, behind the openbao flag ([#6644](https://github.com/corekraft/kore/issues/6644)) ([671baf5](https://github.com/corekraft/kore/commit/671baf51e83eb706254b5b3a85836f90111f7d56))
* **platform-apis:** hold suborg AppProjects while platform-recovery-hold is on ([#6610](https://github.com/corekraft/kore/issues/6610)) ([ddd0854](https://github.com/corekraft/kore/commit/ddd08549a011b7699d513fb12b307ca26fc71d8a))
* **platform-config:** create kore-backup before the other platform-config resources while database-backups is on ([#6511](https://github.com/corekraft/kore/issues/6511)) ([6b088c4](https://github.com/corekraft/kore/commit/6b088c4f5a20f4a47982c4eabc8b241f5d06fbaa))
* **platform-config:** order the platform wildcard Certificate after its other resources behind argocd-core-sync-waves ([#6446](https://github.com/corekraft/kore/issues/6446)) ([71ffcc3](https://github.com/corekraft/kore/commit/71ffcc36dce15fc0e8154204a75182f56e05546d))
* **platform-keycloak:** render the flag service clients from the named-client list ([#7168](https://github.com/corekraft/kore/issues/7168)) ([3d25608](https://github.com/corekraft/kore/commit/3d256080c65e3c4279d8ac9fd52886c0dd4d346f))
* **platform:** admit the watcher's RBAC kinds in the AppProject only while backupWatcher is true ([#6724](https://github.com/corekraft/kore/issues/6724)) ([227756f](https://github.com/corekraft/kore/commit/227756f23c40ef3d4d0edc62872ab5d055fd41f7))
* **platform:** compose the kore-config-delivery features at a named commit, behind config-delivery-composer ([#6402](https://github.com/corekraft/kore/issues/6402)) ([52cc6a3](https://github.com/corekraft/kore/commit/52cc6a3b7fd10eea815f30e0661a566df002e89e))
* **platform:** grant the backup watcher its exact rights behind two flags ([#6705](https://github.com/corekraft/kore/issues/6705)) ([9fc0fa7](https://github.com/corekraft/kore/commit/9fc0fa7f722744a37c5e3e0cd1b6d8bc98421f50))
* **platform:** read release files as git holds them at a tag ([#6558](https://github.com/corekraft/kore/issues/6558)) ([81fd015](https://github.com/corekraft/kore/commit/81fd0152b9fecdba9f8eacde089e3e2b0ee8c79c))
* **platform:** read the BEFORE release files at the last rolled-out tag ([#6562](https://github.com/corekraft/kore/issues/6562)) ([70d5e28](https://github.com/corekraft/kore/commit/70d5e289db918a3f959a4aef88f0be32fd619d6e))
* **platform:** record the last rolled-out tag in platform state ([#6556](https://github.com/corekraft/kore/issues/6556)) ([5b5b62a](https://github.com/corekraft/kore/commit/5b5b62aec1f2abc685a8dcd22a7e3d3e4e834f1e))
* **platform:** render the backup watcher Deployment behind two flags ([#6845](https://github.com/corekraft/kore/issues/6845)) ([30e4d61](https://github.com/corekraft/kore/commit/30e4d613a9c2a0d0df453658ef5ed13d8c53c0ac))
* **platform:** restrict the platform-secrets store to the delivered app namespaces behind a flag ([#6254](https://github.com/corekraft/kore/issues/6254)) ([ba6ce7c](https://github.com/corekraft/kore/commit/ba6ce7c1f15317754bd48d65395ff482e156aada))
* **platform:** seed the canary database with alpha, bravo and charlie through a Job, behind database-backups ([#6468](https://github.com/corekraft/kore/issues/6468)) ([0b27cfc](https://github.com/corekraft/kore/commit/0b27cfc27c025aaf7cde6d0b9f08441dca8fd8f5))
* **platform:** serve the applied revision on the external gateway behind applied-revision-header ([#6341](https://github.com/corekraft/kore/issues/6341)) ([541f83a](https://github.com/corekraft/kore/commit/541f83a1573db9288a0284246878ce549c6388bc))
* **platform:** show each hostname's chain in the platform status ([#5018](https://github.com/corekraft/kore/issues/5018)) ([20598f9](https://github.com/corekraft/kore/commit/20598f926022a721421841622db80e6855a1ed32))
* **policy:** add the schema and validator of an app rule request ([#6760](https://github.com/corekraft/kore/issues/6760)) ([1dc4708](https://github.com/corekraft/kore/commit/1dc4708a882326066f52b1ce4d8d479727fe5ccf))
* **policy:** install the dryrun backup watcher Job constraint in its own folder ([#6856](https://github.com/corekraft/kore/issues/6856)) ([e0f39b1](https://github.com/corekraft/kore/commit/e0f39b19ebe3290ba84887e036705620819330ef))
* **policy:** refuse an app rule match that reaches outside the namespaces of its app ([#6826](https://github.com/corekraft/kore/issues/6826)) ([a1655a0](https://github.com/corekraft/kore/commit/a1655a0cc0a3d09984c547804076e76ad1c61b5b)), closes [#6732](https://github.com/corekraft/kore/issues/6732)
* **policy:** refuse an app-required-labels match that reaches outside the namespaces of its app ([#6833](https://github.com/corekraft/kore/issues/6833)) ([799f3d8](https://github.com/corekraft/kore/commit/799f3d8de9a95f1a9a55133225e77cb92b5dd716)), closes [#6829](https://github.com/corekraft/kore/issues/6829)
* **policy:** render an accepted app rule as a dryrun app-required-labels constraint ([#6831](https://github.com/corekraft/kore/issues/6831)) ([91043a7](https://github.com/corekraft/kore/commit/91043a75e75fad98539563bf448f26400e42c594))
* **portability:** skip the chartless app undercurrent until its charts land ([#6946](https://github.com/corekraft/kore/issues/6946)) ([d49e657](https://github.com/corekraft/kore/commit/d49e6578fc621aff691a3d79e8dcf674455747fd))
* render offline from chart cache ([#6533](https://github.com/corekraft/kore/issues/6533)) ([68c572d](https://github.com/corekraft/kore/commit/68c572dca8e76a3c349e5648433a4615e950f5da))
* **seaweedfs:** write the SeaweedFS write identity once to a root-only file ([#6408](https://github.com/corekraft/kore/issues/6408)) ([eb761cc](https://github.com/corekraft/kore/commit/eb761cc04cc27aa2e7d68b34cfc9719b3b9eea7e))
* **secrets:** add kore secrets certificate capture with a dry run, behind certificate-capture ([#6481](https://github.com/corekraft/kore/issues/6481)) ([e5612fe](https://github.com/corekraft/kore/commit/e5612fe43097c761c9e2500f9177e129707733fd))
* **secrets:** add the certificate capture core behind the certificate-capture flag that is off ([#6444](https://github.com/corekraft/kore/issues/6444)) ([bed8195](https://github.com/corekraft/kore/commit/bed8195c5405651c05f60d583010535b94241c16))
* **secrets:** add the OpenBao store adapter that writes under the suborg and lists names and versions only ([#6640](https://github.com/corekraft/kore/issues/6640)) ([f5fbc69](https://github.com/corekraft/kore/commit/f5fbc69b4467d32acf0fbb37d846bec5dbabd4af))
* **secrets:** add the secrets API handler with its least-role token check, behind a dark flag ([#6607](https://github.com/corekraft/kore/issues/6607)) ([3fb441d](https://github.com/corekraft/kore/commit/3fb441deb00f56af54f3e6e49d31754952752906))
* **undercurrent:** import the code of Undercurrent into apps/undercurrent with no change in behaviour ([#6988](https://github.com/corekraft/kore/issues/6988)) ([9fab42b](https://github.com/corekraft/kore/commit/9fab42b6956c9267fc5f7d75fb7592de445a97ab))
* **undercurrent:** the cockpit publisher writes the mandates section behind the flag ([#7022](https://github.com/corekraft/kore/issues/7022)) ([9799552](https://github.com/corekraft/kore/commit/9799552456b8f3bfdafc73f944a0d71fc43ee99f))
* **undercurrent:** the cockpit snapshot can carry a mandates section, dark ([#7016](https://github.com/corekraft/kore/issues/7016)) ([0fc28ef](https://github.com/corekraft/kore/commit/0fc28efee75d168ef424d736dd7900a11fd98464))
* **undercurrent:** the mandate reader matches pull requests through the issues their bodies name ([#7194](https://github.com/corekraft/kore/issues/7194)) ([c2331e1](https://github.com/corekraft/kore/commit/c2331e1e13624ccd9df862423fc5fa34b8fc50be))
* **undercurrent:** the publisher writes one line for each failed GitHub read ([#7204](https://github.com/corekraft/kore/issues/7204)) ([b1fe1db](https://github.com/corekraft/kore/commit/b1fe1db69f0145af907f3603675d4e781b2f5992))
* **undercurrent:** the pure parser of the pull requests that a mandate names ([#7183](https://github.com/corekraft/kore/issues/7183)) ([9b33717](https://github.com/corekraft/kore/commit/9b33717e599fa2dba0e6a984a9d8f0911b56eb2e))
* **undercurrent:** turn kore-cockpit-mandates on in nonprod under the owner-main waiver ([#7107](https://github.com/corekraft/kore/issues/7107)) ([15c0db5](https://github.com/corekraft/kore/commit/15c0db5ef675e1ebaccbb4ce77ba88f61ebc3aa4))
* **vps:** run the SeaweedFS interim backup target in its own Incus container (part 1) ([#6284](https://github.com/corekraft/kore/issues/6284)) ([e9dfb20](https://github.com/corekraft/kore/commit/e9dfb203fbd0d8c8e6b042689584efbb39bf1cbf))
* **vps:** turn drill-setup on in the local overlay under owner-main's order ([#6689](https://github.com/corekraft/kore/issues/6689)) ([7967ada](https://github.com/corekraft/kore/commit/7967ada463f31d202179ab69b9852b254cbea847))


### Bug fixes

* **backup:** kore backup policy prints the R2 bucket lock, not an S3 policy, for an R2 target ([#6283](https://github.com/corekraft/kore/issues/6283)) ([0bc859f](https://github.com/corekraft/kore/commit/0bc859f8e2602eab8297d2fdcfd9ca72765534fa))
* **cockpit:** read up to five pages of merged pulls and name why ticket counts are unknown ([#7540](https://github.com/corekraft/kore/issues/7540)) ([7b3ab72](https://github.com/corekraft/kore/commit/7b3ab724856a66b9da6bfc4e977ee92cbb7e86af))
* **drill:** give the node directory of the drill tools mode 0755 ([#6711](https://github.com/corekraft/kore/issues/6711)) ([492b57f](https://github.com/corekraft/kore/commit/492b57f2315fa2638bdcf5de990fdfc2e010ae6f))
* **drill:** make the age tools copy safe in Ansible check mode ([#6710](https://github.com/corekraft/kore/issues/6710)) ([68d3cdf](https://github.com/corekraft/kore/commit/68d3cdf4c5a5626a10d94e1126635d57f3a0f98d))
* **drill:** refuse the weekly drill without PGHOST and pin its local gaps ([#6691](https://github.com/corekraft/kore/issues/6691)) ([d19920a](https://github.com/corekraft/kore/commit/d19920ae5113a04971aa2d600ee54ce87e2ecc09))
* **flagger:** drop TRACE events of two Spring web loggers ([#6747](https://github.com/corekraft/kore/issues/6747)) ([bb6137d](https://github.com/corekraft/kore/commit/bb6137d4872de9c5030e0c401cc6dba6085d56fa))
* **flagger:** find and fix the flake in the change chain tests ([#6692](https://github.com/corekraft/kore/issues/6692)) ([b5f5408](https://github.com/corekraft/kore/commit/b5f5408d2f7042cf0517914a716309a900e6cc0f))
* **flagger:** turn the triggers back on when a tamper action throws ([#6698](https://github.com/corekraft/kore/issues/6698)) ([b9b31e0](https://github.com/corekraft/kore/commit/b9b31e044bfde6a8c195ddbac5e14e9de309a202))
* **harness:** a load-only test-budget miss does not fail the full run ([#6648](https://github.com/corekraft/kore/issues/6648)) ([90cc419](https://github.com/corekraft/kore/commit/90cc419421e63b1db2c9d4a3d377ea0b020c1ece))
* **harness:** count Kotlin test files as test files in pr evidence ([#6360](https://github.com/corekraft/kore/issues/6360)) ([1da584f](https://github.com/corekraft/kore/commit/1da584f42962b96a786b63cff721e007e8ca3999)), closes [#6342](https://github.com/corekraft/kore/issues/6342)
* **harness:** count tools/undercurrent-byte-check as tooling in the precheck ([#7095](https://github.com/corekraft/kore/issues/7095)) ([e454142](https://github.com/corekraft/kore/commit/e4541429cd13a7460cb6567ad5bb00c970ad3ed6))
* **harness:** name every flag app command in the no-command error ([#6873](https://github.com/corekraft/kore/issues/6873)) ([b6b1ee6](https://github.com/corekraft/kore/commit/b6b1ee6383dc5d7abea84acd38a61d562be26d91))
* **harness:** print gh failed for a notice only when a gh adapter raised the error ([#7106](https://github.com/corekraft/kore/issues/7106)) ([b52dd9e](https://github.com/corekraft/kore/commit/b52dd9e9f60b962e01e7927d1d18e1fb5f64fed0)), closes [#7104](https://github.com/corekraft/kore/issues/7104)
* **harness:** run each evidence command with CLAUDE_PROJECT_DIR set to its checkout, and point the evidence workflow at the bundle of main ([#7127](https://github.com/corekraft/kore/issues/7127)) ([939e317](https://github.com/corekraft/kore/commit/939e317f356c7b336fb47d8c1f6ee12d9499b99d))
* **harness:** secret-path blocks protected paths read or written, not text ([#6334](https://github.com/corekraft/kore/issues/6334)) ([3c716f9](https://github.com/corekraft/kore/commit/3c716f9fe50e946368e1e19f6790d547e1752e3d))
* **harness:** take the return notice stage as a number in the gh spec ([#7002](https://github.com/corekraft/kore/issues/7002)) ([a250373](https://github.com/corekraft/kore/commit/a2503732c292978cff41293fa02ef8c4555c478f))
* **harness:** the merge-base proof checkout installs tools/kore, which its tests need ([#7430](https://github.com/corekraft/kore/issues/7430)) ([6628df7](https://github.com/corekraft/kore/commit/6628df75162d65ea3f94441885b7de2ec63f69fe))
* **harness:** the pattern check reads a flag constant imported from tools/kore/src ([#6618](https://github.com/corekraft/kore/issues/6618)) ([53a7689](https://github.com/corekraft/kore/commit/53a76895391610a3d657134726f7180891ff90cf))
* **harness:** waive the title and file checks for a tooling-only none diff ([#6943](https://github.com/corekraft/kore/issues/6943)) ([3750140](https://github.com/corekraft/kore/commit/375014093fadfb4843e127e6941d4d1e3305024b))
* **kore-api:** configure kore-api as a domain in the lint file of the Kore CLI ([#7040](https://github.com/corekraft/kore/issues/7040)) ([71b9679](https://github.com/corekraft/kore/commit/71b967994a27b7c396712f815b2227388cb681c6))
* **kore:** gate the platform render on each component's own feature flag ([#6463](https://github.com/corekraft/kore/issues/6463)) ([0c4c8da](https://github.com/corekraft/kore/commit/0c4c8da6291c88354e01f8882060fb19904d4df3))
* **kore:** name each local overlay flag once in its features map ([#6706](https://github.com/corekraft/kore/issues/6706)) ([4a317fd](https://github.com/corekraft/kore/commit/4a317fdb81f07376fe2587bd5a9aebddb0670961))
* **kore:** print help before any call for --help and -h ([#6479](https://github.com/corekraft/kore/issues/6479)) ([334f0cc](https://github.com/corekraft/kore/commit/334f0cc521f2427eb2d32346f6bfa396b668b282))
* **kore:** refuse an envSecrets key with an empty segment in the workload chart ([#6252](https://github.com/corekraft/kore/issues/6252)) ([be6238c](https://github.com/corekraft/kore/commit/be6238c5e857fc8949296c358c8188542c46203a))
* **kore:** refuse envSecrets when the organization or the name is missing ([#6243](https://github.com/corekraft/kore/issues/6243)) ([e0be5a3](https://github.com/corekraft/kore/commit/e0be5a316e2a1de9961dad886d2f45a8ec0bd4ee))
* **kore:** sign each mirror image in the legacy .sig form behind a flag ([#6354](https://github.com/corekraft/kore/issues/6354)) ([05e42bf](https://github.com/corekraft/kore/commit/05e42bfef2f646ad4e6ec88b6f0d9c9b65d4eabe))
* **kore:** the version record write says the record may exist after a timeout ([#7046](https://github.com/corekraft/kore/issues/7046)) ([3b4b8d3](https://github.com/corekraft/kore/commit/3b4b8d336a08f0168ef7db98e9682cb32642eaed))
* **kotlin-bff:** keep the targeting key out of app flag output ([#6221](https://github.com/corekraft/kore/issues/6221)) ([6b771d0](https://github.com/corekraft/kore/commit/6b771d096e51f90e85e1572cbfefff40beaecf67))
* **plans:** set the status of closed plan 23 to done, the value the knowledge-base check accepts ([#6276](https://github.com/corekraft/kore/issues/6276)) ([bc2dfb3](https://github.com/corekraft/kore/commit/bc2dfb320c0bf0ed95c0efa2e7ede193289de3bb))
* **platform:** name the Grafana admin Secret in the throwaway render, not a plain adminPassword ([#6638](https://github.com/corekraft/kore/issues/6638)) ([73e85ae](https://github.com/corekraft/kore/commit/73e85ae52d2a1098471d8d53fedc67e37ca523c6))
* **platform:** refuse a bad commit, environment or features map in the config-delivery composer ([#6466](https://github.com/corekraft/kore/issues/6466)) ([2334ad0](https://github.com/corekraft/kore/commit/2334ad0bc6f275158f37416255f742c526e34168))
* **platform:** skip the wait for an owned CRD whose flag is off ([#7112](https://github.com/corekraft/kore/issues/7112)) ([fb63431](https://github.com/corekraft/kore/commit/fb63431482b41c7c096ca8c1608d992f4ab02f13))
* **scan:** scan the undercurrent npm lockfile with scan-vulns ([#7058](https://github.com/corekraft/kore/issues/7058)) ([3c98b3c](https://github.com/corekraft/kore/commit/3c98b3ce0e06ea119b25aa7d786c6c5049dcee74))
* **undercurrent:** exclude the three named copied files and the one named file from the checks ([#7027](https://github.com/corekraft/kore/issues/7027)) ([0bfd625](https://github.com/corekraft/kore/commit/0bfd62581c44918c9dfae20ad3ed01062a8851c8))
* **undercurrent:** match mandate pulls by the issue they close and show the tier labels ([#7163](https://github.com/corekraft/kore/issues/7163)) ([3658a41](https://github.com/corekraft/kore/commit/3658a41ead264f4c9491b55bbf56d5f3ca4afed0))


### Refactoring

* **drill:** move the drill identity and S3 read credential into their own module ([#6505](https://github.com/corekraft/kore/issues/6505)) ([c193fc9](https://github.com/corekraft/kore/commit/c193fc97cf54314553631e7ff3912d243888513f))
* **drill:** take the canary server through a drill target ([#6509](https://github.com/corekraft/kore/issues/6509)) ([d518563](https://github.com/corekraft/kore/commit/d518563238992a6198027d24767dce9c627ad2c8))
* **flagger:** drop the audiences table CHECKs after Kotlin checks each row ([#6682](https://github.com/corekraft/kore/issues/6682)) ([68ac2c9](https://github.com/corekraft/kore/commit/68ac2c92c7767b5f4de9f5a057ae8ba27decb7ec))
* **flagger:** move ChangeLog from JdbcClient to JDBI ([#6629](https://github.com/corekraft/kore/issues/6629)) ([876223a](https://github.com/corekraft/kore/commit/876223abb0269068afb28f6b6826f604a05140db))
* **flagger:** move FlagReader from JdbcClient to JDBI ([#6597](https://github.com/corekraft/kore/issues/6597)) ([f53520b](https://github.com/corekraft/kore/commit/f53520b85dc43b2e9c9952160da5ec28678f254f))
* **flagger:** move FlagStore from JdbcClient to JDBI ([#6624](https://github.com/corekraft/kore/issues/6624)) ([32e30ea](https://github.com/corekraft/kore/commit/32e30ea7aa17dd60d1aa1cca401d23bf286a06d5))
* **flagger:** move StageRecords from JdbcClient to JDBI ([#6654](https://github.com/corekraft/kore/issues/6654)) ([25d1ee1](https://github.com/corekraft/kore/commit/25d1ee134989a983d3a0f8915f099ab88fb30a90)), closes [#6652](https://github.com/corekraft/kore/issues/6652)
* **flagger:** move the hold table CHECKs and the period end rule to Kotlin ([#6697](https://github.com/corekraft/kore/issues/6697)) ([fed0a29](https://github.com/corekraft/kore/commit/fed0a29491ca0ae791ae264a5596e8738f799a55))
* **flagger:** move the holds queries from JdbcClient to JDBI ([#6656](https://github.com/corekraft/kore/issues/6656)) ([4d5a98b](https://github.com/corekraft/kore/commit/4d5a98b14761914e1de2176103fe7087a7b37cd9))
* **flagger:** move the latest group end rule of FlagReader to Kotlin ([#6676](https://github.com/corekraft/kore/issues/6676)) ([43eccbb](https://github.com/corekraft/kore/commit/43eccbb98c9df676c12515b31e9a9ca5574ecda2)), closes [#6669](https://github.com/corekraft/kore/issues/6669)
* **flagger:** sort the flagger code into packages by domain ([#6588](https://github.com/corekraft/kore/issues/6588)) ([fe04e53](https://github.com/corekraft/kore/commit/fe04e534fc135df0192bd8a343f8619906e6cb53))
* **harness:** import the follow types from the flag barrel ([#7052](https://github.com/corekraft/kore/issues/7052)) ([f3d9bb4](https://github.com/corekraft/kore/commit/f3d9bb4dae211c730534b56e45f614b5a04adb70))
* **harness:** move the help text of flag app into flag-app-help ([#6887](https://github.com/corekraft/kore/issues/6887)) ([2a92986](https://github.com/corekraft/kore/commit/2a92986d036ada72b10a816d62a3c8987d09954a))
* **harness:** move the shared helpers of flag app into flag-app-support and let the client send DELETE ([#6768](https://github.com/corekraft/kore/issues/6768)) ([f9a618f](https://github.com/corekraft/kore/commit/f9a618fb77d36cf26b1abef7c06085587c84a05a))
* **kore-api:** make attach use the async record store ([#7539](https://github.com/corekraft/kore/issues/7539)) ([c4a4412](https://github.com/corekraft/kore/commit/c4a44122e79c7e941ea72fb54b467fc54c33e2f9))
* **kore-api:** make retry use the async record store ([#7544](https://github.com/corekraft/kore/issues/7544)) ([eff34b4](https://github.com/corekraft/kore/commit/eff34b4915558b818a97da96f74f60584dd4218a))
* **kore-api:** make the deploy step, the deploy hook and the gate use the async record store ([#7568](https://github.com/corekraft/kore/issues/7568)) ([a080922](https://github.com/corekraft/kore/commit/a0809227632693baf0b39b1c03531dfa056a3168))
* **kore-api:** make withdraw use the async record store ([#7543](https://github.com/corekraft/kore/issues/7543)) ([1aa0461](https://github.com/corekraft/kore/commit/1aa04610af027ae9851268365e91d629120c48c9)), closes [#7402](https://github.com/corekraft/kore/issues/7402)
* **kore:** make the status command use the async record store ([#7545](https://github.com/corekraft/kore/issues/7545)) ([8d03c24](https://github.com/corekraft/kore/commit/8d03c24b2185e6071891897cc86409a2f1f6c719))
* **kore:** retire gateBumpChecklist now that the bump checklist is built ([#6470](https://github.com/corekraft/kore/issues/6470)) ([7c115ab](https://github.com/corekraft/kore/commit/7c115ab250563886ab2790b6d1bfd8a6754660b2)), closes [#1576](https://github.com/corekraft/kore/issues/1576)
* **platform:** drop the old gateway key from the local, vps and managed-example overlays ([#6634](https://github.com/corekraft/kore/issues/6634)) ([541bea2](https://github.com/corekraft/kore/commit/541bea25f48712f7c64e0e06878f5b43803d49d0))


### Documentation

* **adr:** accept seven flag ADRs and state the sample ratio, read and restore-drill rules ([#6224](https://github.com/corekraft/kore/issues/6224)) ([2e121fd](https://github.com/corekraft/kore/commit/2e121fd8799d32a06c18257af32f290cb3e74aa0))
* **adr:** Argo CD owns each release on kore-nonprod and kore-prod ([#6293](https://github.com/corekraft/kore/issues/6293)) ([88622c6](https://github.com/corekraft/kore/commit/88622c693c55f4ef641991b89fef0dbb4cd04262))
* **adr:** The delivery source of each release ([#6317](https://github.com/corekraft/kore/issues/6317)) ([4437190](https://github.com/corekraft/kore/commit/4437190d9dea258db00e543d9a6b25768a049ebf))
* **agent-runtime:** add the agent runtime domain and its two decisions ([#7285](https://github.com/corekraft/kore/issues/7285)) ([f776b46](https://github.com/corekraft/kore/commit/f776b46bde2d563928b7129ad30aa41a11f47de0))
* **app-flags:** add the gate for the append-only triggers ([#6674](https://github.com/corekraft/kore/issues/6674)) ([515231b](https://github.com/corekraft/kore/commit/515231b667349ba1318fb506ec8ec4b7dc4902ea))
* **app-flags:** import takes a stage of 0 or 1 only ([#6550](https://github.com/corekraft/kore/issues/6550)) ([7c75ef5](https://github.com/corekraft/kore/commit/7c75ef51acee116bd4a55bffca5bafef09af256e))
* **app-flags:** record the SOURCE_IS_SERVICE refusal of import ([#6540](https://github.com/corekraft/kore/issues/6540)) ([aae438a](https://github.com/corekraft/kore/commit/aae438af72591e9bb2959f7f26a2145c949cef39)), closes [#6102](https://github.com/corekraft/kore/issues/6102)
* **app-flags:** state what the read call and the stage record give today ([#6875](https://github.com/corekraft/kore/issues/6875)) ([78da31a](https://github.com/corekraft/kore/commit/78da31a7d62ecdad47ca3e35428f5b6163253ad5))
* **backup:** describe the offsite copy of the stage ledger as it runs now ([#7140](https://github.com/corekraft/kore/issues/7140)) ([0e7eebc](https://github.com/corekraft/kore/commit/0e7eebc49c0a9a89d1ef68fc28cdf8cce0d36efe))
* **backup:** the SeaweedFS runbook lists the owner steps for the write key and the drill identities ([#6375](https://github.com/corekraft/kore/issues/6375)) ([da223c7](https://github.com/corekraft/kore/commit/da223c7e7a78b347c255e9b2925f17488b777bb1))
* **canary-prober:** drop the retired platform-dns flag from the chart text ([#6420](https://github.com/corekraft/kore/issues/6420)) ([1064fd8](https://github.com/corekraft/kore/commit/1064fd811079446e33857cb070d10373be60c45a))
* **ci:** record the narrowed rate-limit skip of the knowledge-base job ([#7123](https://github.com/corekraft/kore/issues/7123)) ([4897ca9](https://github.com/corekraft/kore/commit/4897ca955a43887f1efb70f52b982e4395580f7b))
* **data-protection:** amend the BackupRequest prune rule to match the chart ([#6680](https://github.com/corekraft/kore/issues/6680)) ([4fd267e](https://github.com/corekraft/kore/commit/4fd267e355a665c08f0db54c9f2275230a7aad10))
* **data-protection:** name the backup watcher Deployment facts in the backup ADR ([#6846](https://github.com/corekraft/kore/issues/6846)) ([ef68272](https://github.com/corekraft/kore/commit/ef68272d5abf459d2e3d60e3fe780ff37429c381))
* **data-protection:** name the captured certificate Secret as a recorded exception ([#6452](https://github.com/corekraft/kore/issues/6452)) ([892bdac](https://github.com/corekraft/kore/commit/892bdacfec30c9f74c2a613cac0ddbfb1d2e4438))
* **data-protection:** name the drill S3 read identity as a recorded exception ([#6439](https://github.com/corekraft/kore/issues/6439)) ([50f8460](https://github.com/corekraft/kore/commit/50f84607f8aa4ab8659890be49ba33ce71c2f0fe))
* **data-protection:** name the watcher's account and split its Role rights ([#6699](https://github.com/corekraft/kore/issues/6699)) ([a8c753e](https://github.com/corekraft/kore/commit/a8c753e22a0ce568a233e47ecdfa80de1e3e6c8e))
* **data-protection:** record the drill-only identity as a recorded exception ([#6292](https://github.com/corekraft/kore/issues/6292)) ([c8b6ca3](https://github.com/corekraft/kore/commit/c8b6ca3ef01d0e1db8ed097d54c13800422552c4))
* **data-protection:** record the ledger copy write credential as a secrets exception ([#7157](https://github.com/corekraft/kore/issues/7157)) ([8a9a83b](https://github.com/corekraft/kore/commit/8a9a83ba0b505f6838d8cdcdde371037bdc57f8f))
* **data-protection:** refine the backup hook to a request the backup side serves ([#6486](https://github.com/corekraft/kore/issues/6486)) ([11d61b3](https://github.com/corekraft/kore/commit/11d61b3ffcc7ddbccfd00b46dacd8decbdf26f48))
* **domains:** show no open item for admission policy in the context map ([#6650](https://github.com/corekraft/kore/issues/6650)) ([f4d1ca8](https://github.com/corekraft/kore/commit/f4d1ca8412d35e8d04f3748c1ff2ca02be4f2f1c)), closes [#6622](https://github.com/corekraft/kore/issues/6622)
* **evidence-activation:** propose the judge reads activation evidence through an in-cluster reader ([#6372](https://github.com/corekraft/kore/issues/6372)) ([b126c6e](https://github.com/corekraft/kore/commit/b126c6e9609154fb81df6d42e320316956c96e12))
* **evidence-activation:** record that evaluation_errors is required in the staged flag ADR ([#6950](https://github.com/corekraft/kore/issues/6950)) ([28fb17e](https://github.com/corekraft/kore/commit/28fb17e09986a8afaf52c8fbff7f32dcadf5365d))
* **flag-service:** record the stage record rule of advance ([#6504](https://github.com/corekraft/kore/issues/6504)) ([0988205](https://github.com/corekraft/kore/commit/09882051a6cda0a64b49031b5bbc25372ddc181a))
* **ideas:** link idea 0345 to its issue 6748 ([#6749](https://github.com/corekraft/kore/issues/6749)) ([d155b72](https://github.com/corekraft/kore/commit/d155b7294f3a489feddef7d8469f61c3d703210a))
* **ideas:** measure the hostname constraint on HTTPRoutes against the baseline ([#7114](https://github.com/corekraft/kore/issues/7114)) ([8fc23f1](https://github.com/corekraft/kore/commit/8fc23f11eb1421249422d63e3e4255b8e76a2934))
* **ideas:** record idea 0339 as inconclusive and open its follow-up ([#6238](https://github.com/corekraft/kore/issues/6238)) ([340b0e6](https://github.com/corekraft/kore/commit/340b0e6cb85706662a9fff6fd799089ef870ce8c))
* **ideas:** record the idea to prove observability-record-filter on kore-nonprod ([#6235](https://github.com/corekraft/kore/issues/6235)) ([721fd29](https://github.com/corekraft/kore/commit/721fd2955e5dbe1b7578a1c1b6720cc8cd367730))
* **ideas:** record the ideas for platform hostname ownership and service listener sets in local ([#6722](https://github.com/corekraft/kore/issues/6722)) ([33679dc](https://github.com/corekraft/kore/commit/33679dc486b23727c51b9836a0e601cb2d231147))
* **ideas:** record the live check of policy-inventory in local ([#7103](https://github.com/corekraft/kore/issues/7103)) ([4cadf8a](https://github.com/corekraft/kore/commit/4cadf8a8ed96fbc42a25891fe37a5fb59eb66db0))
* **ideas:** record the outcome of the idea platform-hostname-ownership constraint ([#7122](https://github.com/corekraft/kore/issues/7122)) ([b1fa811](https://github.com/corekraft/kore/commit/b1fa811d0210daf0b640f4bfa97c6d84c84f2e62))
* **ideas:** record the outcome of the idea policy-inventory works live in local ([#7115](https://github.com/corekraft/kore/issues/7115)) ([282f3e8](https://github.com/corekraft/kore/commit/282f3e87184950814403a31fb9680f872a9d187b))
* **identity:** record Access, Grants and agent identity, and the Access and Grants plan ([#6893](https://github.com/corekraft/kore/issues/6893)) ([cc03440](https://github.com/corekraft/kore/commit/cc0344047a2e84a2bbc4ad86516f4323c3940981))
* **identity:** record the decision on token exchange and the session claim in the spike report ([#7439](https://github.com/corekraft/kore/issues/7439)) ([55bb76f](https://github.com/corekraft/kore/commit/55bb76fb81ee78472dda2bbd6f77caea465ef6da))
* **identity:** state the Access and Grants work in the Identity charter and capabilities ([#7000](https://github.com/corekraft/kore/issues/7000)) ([d03cfa7](https://github.com/corekraft/kore/commit/d03cfa7ff0af0849a1442e2338be5d5ec2c0abf6))
* **identity:** the spike report on ServiceAccount token client assertion in the identity provider ([#7075](https://github.com/corekraft/kore/issues/7075)) ([36c6e2c](https://github.com/corekraft/kore/commit/36c6e2c933a07935b4e92a1683261b2cdfd533ff))
* **identity:** the spike report on token exchange and the session claim in the identity provider ([#7210](https://github.com/corekraft/kore/issues/7210)) ([ef8f225](https://github.com/corekraft/kore/commit/ef8f225307ce1b4c281bd940bfc2a850368a3301))
* **index:** add the entry for decision 0303 so kb-check --strict passes on main ([#6457](https://github.com/corekraft/kore/issues/6457)) ([0afda01](https://github.com/corekraft/kore/commit/0afda01bbc5ac8c0f1d5d4420faf999577ca9222))
* **kore-api:** record that Kore attaches each member to each platform product ([#6948](https://github.com/corekraft/kore/issues/6948)) ([90ad500](https://github.com/corekraft/kore/commit/90ad500954dd73a3f1787686438cca9580259da3))
* **lanes:** add the lanes domain and the decision on envoys, lane leads, weights and events ([#7372](https://github.com/corekraft/kore/issues/7372)) ([91b69b3](https://github.com/corekraft/kore/commit/91b69b3cb8d85b09aa5937b6a5e0ad7a95f453a0))
* **name-serving:** own the Gateway certificate release, and keep the issuers with Names and certificates ([#6405](https://github.com/corekraft/kore/issues/6405)) ([5235769](https://github.com/corekraft/kore/commit/5235769ffa91dc6ea59f9435f563bbb2e71aaee6))
* **name-serving:** record one ACME certificate for each environment ([#6435](https://github.com/corekraft/kore/issues/6435)) ([9df0b1a](https://github.com/corekraft/kore/commit/9df0b1a69bb929a85f0636d772d84ab6fcac961d))
* **name-serving:** store the captured ACME Secret in the off-box backup, encrypted ([#6448](https://github.com/corekraft/kore/issues/6448)) ([9f988e8](https://github.com/corekraft/kore/commit/9f988e869902c783547140ab7b122833711396ff))
* **name-serving:** the charter owns the listener-set hostname charts ([#6359](https://github.com/corekraft/kore/issues/6359)) ([a05b0c4](https://github.com/corekraft/kore/commit/a05b0c4b5c3f30092f6a22c9fb31b26a674a81f4))
* **names-certificates:** drop the platform gateway certificate claim, which Name serving owns ([#6395](https://github.com/corekraft/kore/issues/6395)) ([a5f65bf](https://github.com/corekraft/kore/commit/a5f65bfabde5820c51ac0e94d66a01b9931b5a88))
* **operations:** add the anonymous home page check to the Undercurrent real app checks ([#6421](https://github.com/corekraft/kore/issues/6421)) ([75e7f9e](https://github.com/corekraft/kore/commit/75e7f9ee9bdf019f1342565b97c1846673c3bf2b))
* **plans:** close plan 23, replaced by the horizon tiers ([#6253](https://github.com/corekraft/kore/issues/6253)) ([a7a00f8](https://github.com/corekraft/kore/commit/a7a00f8f615261c364ecb9dab958c7811748493e))
* **platform-releases:** draft the nine gaps in platform changes that reach all users at once ([#6639](https://github.com/corekraft/kore/issues/6639)) ([dcd8b1c](https://github.com/corekraft/kore/commit/dcd8b1c1a43528e6da1ac00250eccec6a62a9dbe))
* **platform-releases:** list the platform changes that reach all users at once ([#6379](https://github.com/corekraft/kore/issues/6379)) ([278048b](https://github.com/corekraft/kore/commit/278048b312050cd6c717794eb64700a569c0c9d4))
* **platform:** a product is long-lived and has one lane, and each ticket names one capability ([#7176](https://github.com/corekraft/kore/issues/7176)) ([1e23853](https://github.com/corekraft/kore/commit/1e2385365b4a95c9c1e74c3d976add6bf520df48))
* **policy:** claim the app-rule paths and add the app-admission-rule capability ([#6759](https://github.com/corekraft/kore/issues/6759)) ([11220b9](https://github.com/corekraft/kore/commit/11220b9d5dc9fa9964a81553da5c8f45fe38d21a))
* **policy:** claim the backup watcher's gator suite in the charter ([#6850](https://github.com/corekraft/kore/issues/6850)) ([44622d9](https://github.com/corekraft/kore/commit/44622d9b54f62004b04d79b959e8b25608384364))
* **policy:** correct the synced kinds and the gate of kore-policy-sync in the charter ([#7100](https://github.com/corekraft/kore/issues/7100)) ([9193c36](https://github.com/corekraft/kore/commit/9193c36d1864231e6380268ee661c9e352aba8f1))
* **policy:** name the hosted app admission rule in the Admission policy charter ([#6651](https://github.com/corekraft/kore/issues/6651)) ([98f5971](https://github.com/corekraft/kore/commit/98f5971e3c82380c0ed06724d4d1eb18d02b02a1))
* **policy:** record a hosted app's admission rule as a request to Admission policy ([#6636](https://github.com/corekraft/kore/issues/6636)) ([5874cd4](https://github.com/corekraft/kore/commit/5874cd4f12c3218a757cc856a0b07e8367d01712))
* **policy:** split the first-write approval sentence in app-admission-rule ([#6839](https://github.com/corekraft/kore/issues/6839)) ([2921c50](https://github.com/corekraft/kore/commit/2921c50ecc1ebcc248d69bf067799252543d7f49))
* **policy:** state what the admission gate does when Gatekeeper is down ([#6390](https://github.com/corekraft/kore/issues/6390)) ([7cf8000](https://github.com/corekraft/kore/commit/7cf800086608bfa89a424dee636a93e89e6793a0))
* **principles:** a runtime proof from an agent sandbox proves each change and each activation stage ([#7535](https://github.com/corekraft/kore/issues/7535)) ([7ec4e30](https://github.com/corekraft/kore/commit/7ec4e300b6ef0e6fb244673cb9172b1ac2654238))
* **ranking:** rank the app-admission-rule capability ([#6840](https://github.com/corekraft/kore/issues/6840)) ([fc74274](https://github.com/corekraft/kore/commit/fc74274c7fa540542025d5dcec6fafae26ae5fe8))
* rename the flag service to flagger in four docs files ([#6587](https://github.com/corekraft/kore/issues/6587)) ([19b156a](https://github.com/corekraft/kore/commit/19b156ae2fc6862d3fc8f9c79b4b5b38ce8e7288))
* **seaweedfs:** replace the pending write-key steps with the helper pipe ([#6414](https://github.com/corekraft/kore/issues/6414)) ([6c5e09d](https://github.com/corekraft/kore/commit/6c5e09dc89e228fcbb8fdb9b5f3899bc379a50b5))
* **secrets:** application secrets never enter git and enter only through the secrets API ([#6322](https://github.com/corekraft/kore/issues/6322)) ([741f2c4](https://github.com/corekraft/kore/commit/741f2c45e0a5bb7c13434266d9fdeb446c6f9abf))
* **secrets:** bring the charter up to its accepted decisions and two recorded exceptions ([#6275](https://github.com/corekraft/kore/issues/6275)) ([ff38227](https://github.com/corekraft/kore/commit/ff38227e71f25f4df30c01cc197cf7486c63d7a9))
* **secrets:** propose the root key's two copies and a read-only KV token as the recorded exception ([#6396](https://github.com/corekraft/kore/issues/6396)) ([0b98b83](https://github.com/corekraft/kore/commit/0b98b8307f893db5e79ca27d351c48559ac3e300))
* **secrets:** record the OpenBao backend decision in the application secrets ADR ([#6380](https://github.com/corekraft/kore/issues/6380)) ([c65105e](https://github.com/corekraft/kore/commit/c65105e136cbf77517d41183d0dfde31f1543aaf))
* **secrets:** record two copies of the dump age identity in two places ([#6415](https://github.com/corekraft/kore/issues/6415)) ([1624cdf](https://github.com/corekraft/kore/commit/1624cdf882eb42ad2dcc677dfbf0a3d00098ce3f))
* **undercurrent:** make Undercurrent a platform service that keeps the records of every subject Kore runs ([#6765](https://github.com/corekraft/kore/issues/6765)) ([2ea9070](https://github.com/corekraft/kore/commit/2ea907078555bea6ef54743096535db85fe4c48b))
* **undercurrent:** the requests of Undercurrent name every product the spec asks ([#6939](https://github.com/corekraft/kore/issues/6939)) ([41ea518](https://github.com/corekraft/kore/commit/41ea518d724ec3cfa992e182a5a1e1ba3cf7fe5b))

## [0.72.0](https://github.com/corekraft/kore/compare/v0.71.0...v0.72.0) (2026-12-17)


### Features

* **app-release:** move the nonprod undercurrent release to 05e2ffa5 ([#6017](https://github.com/corekraft/kore/issues/6017)) ([4b89d44](https://github.com/corekraft/kore/commit/4b89d444c386ee2aa4be944dc9c3f99486e50c00))
* **app-release:** move the nonprod undercurrent release to 485387a5 ([#6029](https://github.com/corekraft/kore/issues/6029)) ([07a34f8](https://github.com/corekraft/kore/commit/07a34f874eecd5de5c0d15998318a367aac6fbf9))
* **app-release:** move the nonprod undercurrent release to 7d1b8d7d ([#5926](https://github.com/corekraft/kore/issues/5926)) ([d1c4819](https://github.com/corekraft/kore/commit/d1c48199dd9d3a4c2f5abedf186134f1da263ee2)), closes [#5789](https://github.com/corekraft/kore/issues/5789)
* **app-release:** move the nonprod undercurrent release to c11d0e2f ([#6001](https://github.com/corekraft/kore/issues/6001)) ([a0ac484](https://github.com/corekraft/kore/commit/a0ac484bec3adf76687851ea8adb303d3e47f276))
* **app-release:** move the nonprod undercurrent release to f5500de1 ([#5917](https://github.com/corekraft/kore/issues/5917)) ([278f989](https://github.com/corekraft/kore/commit/278f989da563f4d8a87ee9a0c89c3392e89bf4aa)), closes [#5789](https://github.com/corekraft/kore/issues/5789)
* **ci:** add the app-check workflow that runs kore app-check in an app's pull request ([#5996](https://github.com/corekraft/kore/issues/5996)) ([aa42682](https://github.com/corekraft/kore/commit/aa4268274f272ccf1ed9703bd005260bf23eb5fe))
* **cockpit:** add the uptime subcommand that prints or posts the uptime field ([#6022](https://github.com/corekraft/kore/issues/6022)) ([1d4a351](https://github.com/corekraft/kore/commit/1d4a351fd77787bd50196049aa420fccc4db123e))
* **cockpit:** print the body size of a post and warn above 48 KiB ([#6049](https://github.com/corekraft/kore/issues/6049)) ([8ab2b69](https://github.com/corekraft/kore/commit/8ab2b69da87ffbbc8939cdb3e26057970101cf0f)), closes [#6033](https://github.com/corekraft/kore/issues/6033)
* **flag-service:** build the walking skeleton of the flag service ([#5985](https://github.com/corekraft/kore/issues/5985)) ([4c58221](https://github.com/corekraft/kore/commit/4c58221f4b4b5253915625f3aea58db7ea38fd74))
* **flag-service:** re-land the walking skeleton with the charts the portability check needs ([#6052](https://github.com/corekraft/kore/issues/6052)) ([f84e1ac](https://github.com/corekraft/kore/commit/f84e1ac05ba13379f6e1178b99fcc78b0fbe3fa3))
* **harness:** add the activation record module for flag activation records ([#5874](https://github.com/corekraft/kore/issues/5874)) ([8bbd1ee](https://github.com/corekraft/kore/commit/8bbd1ee0c4b1af15fe31497aaaa258bf73aa92d2))
* **harness:** read capability activations from git, not the ledger ([#5902](https://github.com/corekraft/kore/issues/5902)) ([7590b63](https://github.com/corekraft/kore/commit/7590b63fbe692ccfe348f4ebf912e875c380e6bf))
* **harness:** write the activation record in git when flag activate turns a flag on ([#5888](https://github.com/corekraft/kore/issues/5888)) ([b72dbff](https://github.com/corekraft/kore/commit/b72dbff27ae339b2b58c4f37ed4cea7a40b6b04d))
* **hosts:** install the 13 agent skills on kore-agent-runner from Ansible ([#5728](https://github.com/corekraft/kore/issues/5728)) ([0a6b2b9](https://github.com/corekraft/kore/commit/0a6b2b926669aa459f65058d941a8747c559c30c))
* **images:** trust the app workflow commit of the N-1 check job on nonprod ([#5983](https://github.com/corekraft/kore/issues/5983)) ([4f48c33](https://github.com/corekraft/kore/commit/4f48c33f61e747a7e7a54a4efdde7bf102757c1c))
* **kore:** accept branch-by-abstraction in the shared safety-pattern rule ([#5883](https://github.com/corekraft/kore/issues/5883)) ([4405ea9](https://github.com/corekraft/kore/commit/4405ea9b74953c8c7f4290cb075350ae9cc466fb)), closes [#5855](https://github.com/corekraft/kore/issues/5855)
* **kore:** add the harness cockpit publish dry run for the plan block ([#5903](https://github.com/corekraft/kore/issues/5903)) ([411ae8b](https://github.com/corekraft/kore/commit/411ae8bd149b58f7139aebd5e1f3291e244b4fe7))
* **kore:** add the sign-in test user sweeper that removes an expired User and its password Secret ([#6009](https://github.com/corekraft/kore/issues/6009)) ([42a6282](https://github.com/corekraft/kore/commit/42a62825801f968532acd9ce8a97e97b67fa0825))
* **kore:** add the sign-in test user's namespace, password, realm, RBAC and admission guard behind a flag that is off ([#6002](https://github.com/corekraft/kore/issues/6002)) ([fc5af45](https://github.com/corekraft/kore/commit/fc5af458ccab3e31a694e75a913ba941a0eccdfd))
* **kore:** copy the undercurrent snapshot contract into the harness ([#5892](https://github.com/corekraft/kore/issues/5892)) ([3553e60](https://github.com/corekraft/kore/commit/3553e60d830fb271ed249a740c9191957964edf7))
* **kore:** copy the undercurrent snapshot fixtures into the harness ([#5905](https://github.com/corekraft/kore/issues/5905)) ([ae8fe49](https://github.com/corekraft/kore/commit/ae8fe49c93a59da422e8526f3f118f6f0547be37))
* **kore:** hand the kore-canary-prober release to Argo CD ([#6011](https://github.com/corekraft/kore/issues/6011)) ([01d9951](https://github.com/corekraft/kore/commit/01d99517b1b1b5a558327fd037c39385a3538cce))
* **kore:** let the sign-in check open one path of a service and save a screenshot and the visible text ([#5869](https://github.com/corekraft/kore/issues/5869)) ([ad000e4](https://github.com/corekraft/kore/commit/ad000e4e04368a199f6560df712305ea529ae00d))
* **kore:** look up each service's plan from the harness-only plan catalog ([#5871](https://github.com/corekraft/kore/issues/5871)) ([d5df14f](https://github.com/corekraft/kore/commit/d5df14fdf17dbb1de026cad2b26cf4bdd750c201))
* **kore:** run the N-1 check in its own job and make signing need its success ([#5973](https://github.com/corekraft/kore/issues/5973)) ([72647a9](https://github.com/corekraft/kore/commit/72647a9e49adff742e94cb42217c07dc15ec9cf8))
* **kore:** share the safety-pattern rule and check a squash of a pull request with it ([#5868](https://github.com/corekraft/kore/issues/5868)) ([e63a2a0](https://github.com/corekraft/kore/commit/e63a2a0eeafe49e4863df558203cafb1169a099a))
* **kore:** sign the sign-in test user's proof Job in with the login form, and check the second sign-in is refused ([#6008](https://github.com/corekraft/kore/issues/6008)) ([282a208](https://github.com/corekraft/kore/commit/282a20832c1964153872f747c25df09f328f36f2))
* **undercurrent:** add the 14-day strip and the worst day to the uptime classifier ([#6013](https://github.com/corekraft/kore/issues/6013)) ([67a3d8e](https://github.com/corekraft/kore/commit/67a3d8ed3db68f84910c7e25c0236c84d89bfee8))
* **undercurrent:** add the plan block to the snapshot builder ([#5944](https://github.com/corekraft/kore/issues/5944)) ([9bcaa15](https://github.com/corekraft/kore/commit/9bcaa1563cf8687781af4e0e07d516092c0e6bd6)), closes [#5809](https://github.com/corekraft/kore/issues/5809)
* **undercurrent:** add the uptime publisher Dockerfile and its release step ([#6027](https://github.com/corekraft/kore/issues/6027)) ([a814cd6](https://github.com/corekraft/kore/commit/a814cd6ca31932870ec4c84c1e4dc622c90c7b32))
* **undercurrent:** allow null in a strip day of the snapshot schema ([#6020](https://github.com/corekraft/kore/issues/6020)) ([b2a835f](https://github.com/corekraft/kore/commit/b2a835f09ff6b96182544d06c1d750e989bfbde2)), closes [#6015](https://github.com/corekraft/kore/issues/6015)
* **undercurrent:** build the plan snapshot with a type guard ([#5939](https://github.com/corekraft/kore/issues/5939)) ([060feee](https://github.com/corekraft/kore/commit/060feee4b807ce16d2cef74a4b56c345c0723478)), closes [#5757](https://github.com/corekraft/kore/issues/5757)
* **undercurrent:** classify the uptime state from the canary logs ([#6010](https://github.com/corekraft/kore/issues/6010)) ([2e45486](https://github.com/corekraft/kore/commit/2e45486089dcd5cd39a975f3c6faa84f221ce5c1))
* **undercurrent:** define the activation interface with a fake ([#5842](https://github.com/corekraft/kore/issues/5842)) ([a60be68](https://github.com/corekraft/kore/commit/a60be68972e9950cb0c9a10ab3a369b85e2bace9))
* **undercurrent:** give each active flag a since-date from the git commit date ([#5975](https://github.com/corekraft/kore/issues/5975)) ([4aecf3c](https://github.com/corekraft/kore/commit/4aecf3cb6cb45693116506a1669d2ef735758fd0))
* **undercurrent:** give each plan step its ticket link and the purpose line ([#5851](https://github.com/corekraft/kore/issues/5851)) ([6c47568](https://github.com/corekraft/kore/commit/6c47568d785f304bef9588ee35c2514b62d0f17c))
* **undercurrent:** give each plan step its ticket number as alias in the snapshot builder ([#5950](https://github.com/corekraft/kore/issues/5950)) ([3efe0fe](https://github.com/corekraft/kore/commit/3efe0fe280887df5d8832713636ec91e75fa5842))
* **undercurrent:** post the snapshot from the publish command behind COCKPIT_PUBLISH ([#5967](https://github.com/corekraft/kore/issues/5967)) ([30f4420](https://github.com/corekraft/kore/commit/30f442042366c2dddec2277a435240063bc0f342))
* **undercurrent:** read a plan file into steps with state words ([#5850](https://github.com/corekraft/kore/issues/5850)) ([d56c028](https://github.com/corekraft/kore/commit/d56c02849f38d72eeb7011df1ff95501bd033041))
* **undercurrent:** read activation cells from the flag manifest and the overlays ([#5931](https://github.com/corekraft/kore/issues/5931)) ([f976bf6](https://github.com/corekraft/kore/commit/f976bf67e607f485c5280569da30ec5686d3b8ba))
* **undercurrent:** read and post the uptime field from the canary log folder ([#6014](https://github.com/corekraft/kore/issues/6014)) ([21cd25e](https://github.com/corekraft/kore/commit/21cd25e83a89bd387db8ecc8f192fe47a160877c))
* **undercurrent:** read ideas into the five glance stages from the issue labels and pull requests ([#5929](https://github.com/corekraft/kore/issues/5929)) ([dcbca2e](https://github.com/corekraft/kore/commit/dcbca2e585f0771fc11205d12d74ca25a8403bc7))
* **undercurrent:** refuse a token, a key or a private path in a snapshot ([#5841](https://github.com/corekraft/kore/issues/5841)) ([35868dd](https://github.com/corekraft/kore/commit/35868dd096b7570211465844450e98531e344b68))
* **undercurrent:** request the GitHub OIDC token and post a snapshot with it ([#5964](https://github.com/corekraft/kore/issues/5964)) ([609fa77](https://github.com/corekraft/kore/commit/609fa7733f81119ed2b1ac45cc753b1216e0f816))
* **undercurrent:** run the cockpit publish command from a scheduled workflow ([#5998](https://github.com/corekraft/kore/issues/5998)) ([92da50b](https://github.com/corekraft/kore/commit/92da50b87eed7ba22f321e8269019e1cef877f40))
* **undercurrent:** turn the cockpit availability flag on in nonprod ([#6004](https://github.com/corekraft/kore/issues/6004)) ([2b277e2](https://github.com/corekraft/kore/commit/2b277e2a4dc08a3ff5bdb1e5fbb50273b2b3f72d))
* **undercurrent:** turn the cockpit heartbeat flag on in nonprod ([#6019](https://github.com/corekraft/kore/issues/6019)) ([91aa92e](https://github.com/corekraft/kore/commit/91aa92e785d0063aa12aff52a5b986238086d15f))
* **undercurrent:** turn the cockpit screen flag on in nonprod ([#5918](https://github.com/corekraft/kore/issues/5918)) ([29378cb](https://github.com/corekraft/kore/commit/29378cb5cf8e5f3f173faa9ef5935c96a4e8dc82))


### Bug fixes

* **ci:** render the sealed-secrets chart from a committed archive that kore checks first ([#5976](https://github.com/corekraft/kore/issues/5976)) ([0d0fb56](https://github.com/corekraft/kore/commit/0d0fb56d6c39ed164b48172ec486d365b7ccacf8))
* **delivery:** dismiss stale reviews on push for the kore main ruleset ([#5856](https://github.com/corekraft/kore/issues/5856)) ([aec97f8](https://github.com/corekraft/kore/commit/aec97f8337a27f6ff3f7fabfab9acf46a65e8fef))
* **harness:** check only the overlay write in the flag activate specs ([#5907](https://github.com/corekraft/kore/issues/5907)) ([87ad08e](https://github.com/corekraft/kore/commit/87ad08ede5d719b9eb25da5c27bde384a26d2138)), closes [#5906](https://github.com/corekraft/kore/issues/5906)
* **harness:** drop the Step N prefix from each plan step title ([#5916](https://github.com/corekraft/kore/issues/5916)) ([2465524](https://github.com/corekraft/kore/commit/24655246d50560c52b48f34e7a9098b880e3b1ac))
* **harness:** give the unit run 240 s and a wider spec file margin until it has two shards ([#5889](https://github.com/corekraft/kore/issues/5889)) ([bd9c370](https://github.com/corekraft/kore/commit/bd9c37014c24da1d29a9b40fc123568e8c7ebec7)), closes [#5873](https://github.com/corekraft/kore/issues/5873)
* **harness:** ignore a glossary link label only where it is the linked decision's title ([#5801](https://github.com/corekraft/kore/issues/5801)) ([029ec14](https://github.com/corekraft/kore/commit/029ec14f8d7eb9789f5e995203abcbf283f812b5))
* **harness:** let the publish job of the cockpit Action hold id-token write ([#5972](https://github.com/corekraft/kore/issues/5972)) ([53ffc77](https://github.com/corekraft/kore/commit/53ffc77ca41fde24bd2376c650fb6b185d6df149))
* **harness:** read the PR's comments from REST with each account's type and App slug ([#5846](https://github.com/corekraft/kore/issues/5846)) ([1406224](https://github.com/corekraft/kore/commit/140622494824d01b1f5c8034eb9c6310e28772f0))
* **harness:** the branch review diffs against origin/main, not the local main ref ([#5884](https://github.com/corekraft/kore/issues/5884)) ([0040de9](https://github.com/corekraft/kore/commit/0040de923d96476a4df5c81967cc89bc6fcb9a67))
* **harness:** the judge counts a verdict only from the account type it needs ([#5886](https://github.com/corekraft/kore/issues/5886)) ([ccabc88](https://github.com/corekraft/kore/commit/ccabc88b501daa93432c18a78c90d3f2b48d9ce5))
* **harness:** the judge counts an app/&lt;slug&gt; reviewer only for that App bot account ([#5849](https://github.com/corekraft/kore/issues/5849)) ([17048d1](https://github.com/corekraft/kore/commit/17048d1e4911acdb5eac586a912062d497a78a18))
* **harness:** the judge's trail reads reviews and comments through REST with the author type ([#5853](https://github.com/corekraft/kore/issues/5853)) ([555a1f9](https://github.com/corekraft/kore/commit/555a1f96f1920f67f559a3ebc4e0c89e823979c4))
* **harness:** the publish dry run prints the snapshot that the builder returns ([#5960](https://github.com/corekraft/kore/issues/5960)) ([ea54170](https://github.com/corekraft/kore/commit/ea541708eeac7792dd87c74c03bffd6771262fb3))
* **harness:** the queue merge and judge approve read reviews and comments through REST ([#5865](https://github.com/corekraft/kore/issues/5865)) ([718a5d8](https://github.com/corekraft/kore/commit/718a5d82ffc3208deb92c03858ea36b24e3c61bf))
* **harness:** the watching spec names the cockpit uptime command that kore 6022 added ([#6025](https://github.com/corekraft/kore/issues/6025)) ([15b3160](https://github.com/corekraft/kore/commit/15b316052a1474189378df4ea872d87c32d9f73b))
* **kore:** add kore app-check, the plaintext scan and safety-pattern check for an app's pull request ([#5988](https://github.com/corekraft/kore/issues/5988)) ([a715c28](https://github.com/corekraft/kore/commit/a715c28f047587f1673ff98199a5c5fa94c25abf))
* **kore:** check each commit of an app image range against its own safety pattern ([#5965](https://github.com/corekraft/kore/issues/5965)) ([25d7b72](https://github.com/corekraft/kore/commit/25d7b7270598593e40ebc203eb7a44db2753f99e))
* **kore:** drop the empty sweeper describe left when the run spec moved to the integration tier ([#6021](https://github.com/corekraft/kore/issues/6021)) ([fa49d00](https://github.com/corekraft/kore/commit/fa49d00f10413e914817d4d4758a6e7a144479f1))
* **kore:** make the sign-in check wait for the expected text, then save the picture and the text in every case ([#5930](https://github.com/corekraft/kore/issues/5930)) ([fb6229d](https://github.com/corekraft/kore/commit/fb6229da717cc0834b4ad1136616141b874793ee))
* **undercurrent:** the publish command refuses a plan with no steps, or a catalog with no plan ([#5969](https://github.com/corekraft/kore/issues/5969)) ([06b438f](https://github.com/corekraft/kore/commit/06b438fc46c28dd179fd665e67a4e7d7ab82e3c3))


### Documentation

* **flags:** feature flagging as a service with an API and database tables ([#5698](https://github.com/corekraft/kore/issues/5698), [#5910](https://github.com/corekraft/kore/issues/5910)) ([#5966](https://github.com/corekraft/kore/issues/5966)) ([1c559ec](https://github.com/corekraft/kore/commit/1c559ec749eee6ef683bb1eac540c8914a14f4ca))
* **ideas:** record that a merge alone moves the nonprod app ([#6038](https://github.com/corekraft/kore/issues/6038)) ([843ab6f](https://github.com/corekraft/kore/commit/843ab6f9a366bca3f2590d863ec013a4e284b779))
* **judge:** give the judge a launch brief rule and one send-back ([#5900](https://github.com/corekraft/kore/issues/5900)) ([f53e517](https://github.com/corekraft/kore/commit/f53e517ab3308d840262d386a73b5bdc7c81bdd8))
* **principles:** drop minimal dependencies and allow any dependency with no known vulnerability ([#5877](https://github.com/corekraft/kore/issues/5877)) ([61015ee](https://github.com/corekraft/kore/commit/61015eeca99ee7d3cdd51e89c4fcc5ad7a9ea869))
* **principles:** drop the code section and keep errors and output under the first-class user ([#5897](https://github.com/corekraft/kore/issues/5897)) ([187c80d](https://github.com/corekraft/kore/commit/187c80df4b9ea68c93ef98f548a2a7134885615c))
* **principles:** drop the three hc terminal principles ([#5845](https://github.com/corekraft/kore/issues/5845)) ([1381695](https://github.com/corekraft/kore/commit/1381695452cfbb61046b255d9e6bf14eb10d86f5))
* **principles:** drop validate before touching a cluster ([#5837](https://github.com/corekraft/kore/issues/5837)) ([ab972e4](https://github.com/corekraft/kore/commit/ab972e4f62d4118779f68a56494988d5696a1b8e))
* **principles:** every operation is safe to retry ([#5829](https://github.com/corekraft/kore/issues/5829)) ([2333168](https://github.com/corekraft/kore/commit/23331684cdc72277ce402d0d01600c643f3efa51))
* **principles:** everything has a canonical name ([#5949](https://github.com/corekraft/kore/issues/5949)) ([d39c48f](https://github.com/corekraft/kore/commit/d39c48f0f18d4c4e1066e3b07b217b381a228774))
* **principles:** merging is safe, and each significant change is a decision ([#5925](https://github.com/corekraft/kore/issues/5925)) ([d43d1bb](https://github.com/corekraft/kore/commit/d43d1bbc17cfb73bc7b3c5498dbedd21ea8c478d))
* **principles:** repeated friction improves the tooling ([#5885](https://github.com/corekraft/kore/issues/5885)) ([4c31d90](https://github.com/corekraft/kore/commit/4c31d9079570eb1d7ab0ca63c5fb188cc5bddc5d))
* **principles:** restore drills prove each backup ([#5821](https://github.com/corekraft/kore/issues/5821)) ([89c3dbe](https://github.com/corekraft/kore/commit/89c3dbe5f3087b6057906e5a6a7be7601ac1699d))
* **principles:** the principles agree with each other as one set ([#5952](https://github.com/corekraft/kore/issues/5952)) ([1bd5fb7](https://github.com/corekraft/kore/commit/1bd5fb79dd659c0c1f3d7887b102061298da2a63))
* **principles:** the principles index is a one-page overview ([#5955](https://github.com/corekraft/kore/issues/5955)) ([fc1c787](https://github.com/corekraft/kore/commit/fc1c787caee01724e509d8d5c6c6a9594db6dcbd))
* **principles:** try each change, observe its rollout, and let tests drive the interface ([#5915](https://github.com/corekraft/kore/issues/5915)) ([ec0e55a](https://github.com/corekraft/kore/commit/ec0e55ab4f784a3491255749f614a05336f733a7))
* **undercurrent:** add the availability step before uptime to the cockpit plan ([#5945](https://github.com/corekraft/kore/issues/5945)) ([6331a67](https://github.com/corekraft/kore/commit/6331a6730b6967a6902841b3d1d76eee2f8bd31c))
* **undercurrent:** list the new split tickets and sync their titles in the plan ([#5828](https://github.com/corekraft/kore/issues/5828)) ([9ac814c](https://github.com/corekraft/kore/commit/9ac814c13e647e856a7f596176703970bd7c058f))
* **undercurrent:** record the cockpit decision, its terms and its plan ([#5733](https://github.com/corekraft/kore/issues/5733)) ([95757cc](https://github.com/corekraft/kore/commit/95757cc430ece630337eff5b162770e83e298bff))
* **undercurrent:** record the stable key, the alias rules and the record model as an ADR ([#5836](https://github.com/corekraft/kore/issues/5836)) ([6bcb8d9](https://github.com/corekraft/kore/commit/6bcb8d9a035424cc894ac1845f74ab20c89e291e)), closes [#5783](https://github.com/corekraft/kore/issues/5783)
* **undercurrent:** tick the own plan ticket and move Next to Step 3 ([#5928](https://github.com/corekraft/kore/issues/5928)) ([15e218c](https://github.com/corekraft/kore/commit/15e218c38348f486709afe3b5cccc4c34bc62cff))

## [0.71.0](https://github.com/corekraft/kore/compare/v0.70.0...v0.71.0) (2026-12-16)


### Features

* **app-release:** commit the first release file of undercurrent on nonprod ([#5611](https://github.com/corekraft/kore/issues/5611)) ([f73f28b](https://github.com/corekraft/kore/commit/f73f28b35b4c3aa8cd0b6aa32241bf3f7d3c97ba))
* **app-release:** commit the first release file of undercurrent on prod ([#5653](https://github.com/corekraft/kore/issues/5653)) ([e85a67a](https://github.com/corekraft/kore/commit/e85a67ad798b6672630a40c1a1050c06fc1dcc25))
* **catalog:** let portal-staged-install and golden-path-signin-after-portal apply to nonprod and prod ([#5659](https://github.com/corekraft/kore/issues/5659)) ([0a4c346](https://github.com/corekraft/kore/commit/0a4c346f0bc24c718a1a76f372699ccab98c9414))
* **config:** add the external gateway flags to the nonprod and prod overlays ([#5381](https://github.com/corekraft/kore/issues/5381)) ([60afa1e](https://github.com/corekraft/kore/commit/60afa1e1f59ee25005a511eaea37b68e9d82d735))
* **config:** declare app-delivery off in nonprod and prod and hold the nonprod kore-local-tls values file ([#5656](https://github.com/corekraft/kore/issues/5656)) ([1228bc2](https://github.com/corekraft/kore/commit/1228bc2d372293c1f8be33dc06e1cf9a6e238b89))
* **config:** hold the nonprod domains behind overlay-real-domain ([#5628](https://github.com/corekraft/kore/issues/5628)) ([3dafe36](https://github.com/corekraft/kore/commit/3dafe365867f4d6fb9e7b5d8a976a0b05d057562))
* **config:** hold the prod domains behind overlay-real-domain-prod ([#5632](https://github.com/corekraft/kore/issues/5632)) ([488766a](https://github.com/corekraft/kore/commit/488766a20c0711b15841aa23e50fcae96eb22e94))
* **config:** mirror the platform images and the k3s values in nonprod and prod ([#5392](https://github.com/corekraft/kore/issues/5392)) ([f3b4b58](https://github.com/corekraft/kore/commit/f3b4b5828f6f06fae7171ed151b321a301209c77))
* **config:** turn the two mirror flags on in nonprod ([#5631](https://github.com/corekraft/kore/issues/5631)) ([7f20e85](https://github.com/corekraft/kore/commit/7f20e85fd7f5fedaab4b0f0442e6275aacd55400))
* **evidence:** turn eight run 12 flags on in nonprod ([#5581](https://github.com/corekraft/kore/issues/5581)) ([26e6bf9](https://github.com/corekraft/kore/commit/26e6bf9758143abc033f25da6a555028835dc5d4))
* **evidence:** turn four epyc ingress flags on in prod ([#5622](https://github.com/corekraft/kore/issues/5622)) ([1e6494a](https://github.com/corekraft/kore/commit/1e6494a6eda6e6366c4bb4c204a3ea177a17e8ea))
* **evidence:** turn nonprod-clears-prod on in local ([#5576](https://github.com/corekraft/kore/issues/5576)) ([20319ba](https://github.com/corekraft/kore/commit/20319baca12e330e5fb9253ef62177e8b4e8bb86))
* **evidence:** turn the five base flags on in prod ([#5635](https://github.com/corekraft/kore/issues/5635)) ([244e098](https://github.com/corekraft/kore/commit/244e098f2c7a8d3fd3da75fe0ecbe51dfeef849f))
* **evidence:** turn the mirror and in-cluster-ca flags on in prod ([#5640](https://github.com/corekraft/kore/issues/5640)) ([92cbfdf](https://github.com/corekraft/kore/commit/92cbfdfd5c43677a3c00c5092e6b5b737c726d63))
* **evidence:** turn the six platform flags on in prod ([#5641](https://github.com/corekraft/kore/issues/5641)) ([2bd1684](https://github.com/corekraft/kore/commit/2bd1684daad5e6b6ca6563191e75c09026dab7cb))
* **evidence:** turn two app eval flags on in vps ([#5603](https://github.com/corekraft/kore/issues/5603)) ([230ed42](https://github.com/corekraft/kore/commit/230ed42ce8b417f70d8d05d2c4c294bf8e070ffd))
* **evidence:** turn two nonprod-cleared flags on in prod ([#5600](https://github.com/corekraft/kore/issues/5600)) ([0cd460f](https://github.com/corekraft/kore/commit/0cd460fe8c4ce19352c2b63c2960b8b21f2359ad))
* **golden-path:** omit a migration until its release file exists, behind a flag ([#5573](https://github.com/corekraft/kore/issues/5573)) ([8f39850](https://github.com/corekraft/kore/commit/8f39850e48d8971f396295cce35aa8b1b1b17072))
* **images:** pass the last published commit to kore eval, behind a flag ([#5563](https://github.com/corekraft/kore/issues/5563)) ([43658ae](https://github.com/corekraft/kore/commit/43658aebf1df96902ec4c5e45be1a987353f63a3))
* **images:** render the image scan report with its database date ([#5037](https://github.com/corekraft/kore/issues/5037)) ([571e409](https://github.com/corekraft/kore/commit/571e409c66194afc1773a5e3424ff1fd4d1b9a67))
* **images:** trust the app workflow commit of the second pin on nonprod and prod ([#5606](https://github.com/corekraft/kore/issues/5606)) ([6c0d800](https://github.com/corekraft/kore/commit/6c0d80048e4774c3db18c4274bc30fc648c17dab))
* **prod:** declare portal-staged-install and golden-path-signin-after-portal flags off ([#5681](https://github.com/corekraft/kore/issues/5681)) ([48c9524](https://github.com/corekraft/kore/commit/48c9524b25bc496ff1a205207fc743eaddca4ec9))
* **secrets:** add the cloudflare dns token files for nonprod and prod ([#5655](https://github.com/corekraft/kore/issues/5655)) ([a4d6b91](https://github.com/corekraft/kore/commit/a4d6b91b376db45cc4eca13b88c00b0236129b14))


### Bug fixes

* **config:** accept a real overlay domain when acme-issuers is on ([#5612](https://github.com/corekraft/kore/issues/5612)) ([1b4db53](https://github.com/corekraft/kore/commit/1b4db5309695f4448eb6fbe5eb0ca4b72157ef13))
* **config:** pass the external gateway issuer to the config delivery chart behind external-gateway-static-listener ([#5582](https://github.com/corekraft/kore/issues/5582)) ([49a2d4c](https://github.com/corekraft/kore/commit/49a2d4c6b3405c1468b49f1cf039e8653a0b3b88))
* **config:** read the static listener flag by name in the platform wildcard fix ([#5682](https://github.com/corekraft/kore/issues/5682)) ([034cd07](https://github.com/corekraft/kore/commit/034cd07c29ea1b334ea52d85a5784fc192558039))
* **deps:** update semver to 7.8.6 in tools/kore ([#5721](https://github.com/corekraft/kore/issues/5721)) ([a359233](https://github.com/corekraft/kore/commit/a35923332fc17511e68644d73b433ee527dd9e55))
* **evidence:** name the decision by title in the skipped-outcome line ([#5629](https://github.com/corekraft/kore/issues/5629)) ([9448e43](https://github.com/corekraft/kore/commit/9448e434cddd9e0191c1d13552c079f4209da236))
* **evidence:** update the flag lists of the integration specs to the nonprod and prod overlays ([#5608](https://github.com/corekraft/kore/issues/5608)) ([d0c9be4](https://github.com/corekraft/kore/commit/d0c9be4f808f3b2aced5a4c1d4997d0b7bca6b86))
* **golden-path:** pass appImageGhcrPull to the delivery chart as a helm argument ([#5571](https://github.com/corekraft/kore/issues/5571)) ([99426e3](https://github.com/corekraft/kore/commit/99426e3cfabf5a1eadffca6529e142ab9bea34cd))
* **golden-path:** pass the prune guard to the delivery chart and guard the platform delivery args ([#5580](https://github.com/corekraft/kore/issues/5580)) ([d8f5be4](https://github.com/corekraft/kore/commit/d8f5be48ab659faa71272062f03f49cbca2a1cc7))
* **golden-path:** wait only for the namespaces of the services the environment delivers ([#5584](https://github.com/corekraft/kore/issues/5584)) ([ed2fff0](https://github.com/corekraft/kore/commit/ed2fff056ea2131966cb5eca8ed728bc89d86bd1))
* **harness:** let the flag audit count a nonprod clearance for a prod flag ([#5639](https://github.com/corekraft/kore/issues/5639)) ([fc366ac](https://github.com/corekraft/kore/commit/fc366ac6bb8559c3bc80f11a599c05e1fbe32e7f))
* **skills:** remove the dangling link inside the test-driven-development skill ([#5719](https://github.com/corekraft/kore/issues/5719)) ([ecba5c4](https://github.com/corekraft/kore/commit/ecba5c45b6bbe5dd12a319e3c3bb06e7610de44f))


### Documentation

* **agents:** trim AGENTS.md to a section index with one file per principle ([#5663](https://github.com/corekraft/kore/issues/5663)) ([90b58a8](https://github.com/corekraft/kore/commit/90b58a8f5bed471dffb4818820a22e83554564df))
* **ideas:** file eight harness ideas from the 2026-12-16 retro ([#5720](https://github.com/corekraft/kore/issues/5720)) ([a097e7b](https://github.com/corekraft/kore/commit/a097e7b9ef9aca3119ed354dc140ebd88c1520fe))
* **ideas:** quiet the flag-activation warning on proof-backed activations ([#5726](https://github.com/corekraft/kore/issues/5726)) ([394f2d3](https://github.com/corekraft/kore/commit/394f2d3b3d620fe465a2e9a8f559fa04934a29a7))
* **ideas:** record the attempt 6 outcomes of nine flags on nonprod ([#5607](https://github.com/corekraft/kore/issues/5607)) ([81d5642](https://github.com/corekraft/kore/commit/81d56423c4db391ad558e86186d2317ae6bc7747))
* **ideas:** record the fixture run outcomes of two app eval flags ([#5588](https://github.com/corekraft/kore/issues/5588)) ([435b331](https://github.com/corekraft/kore/commit/435b331acf90f3762da176b872f637d33de0ced6))
* **ideas:** record the outcomes of fifteen flags on nonprod and prod ([#5664](https://github.com/corekraft/kore/issues/5664)) ([a6097ee](https://github.com/corekraft/kore/commit/a6097ee08d99a47c30a1d8328279e20e3a682954))
* **ideas:** record the outcomes of four flags in run 15 on nonprod ([#5647](https://github.com/corekraft/kore/issues/5647)) ([877cb93](https://github.com/corekraft/kore/commit/877cb9345000a14237d04916441772f130964072))
* **ideas:** record the outcomes of in-cluster-ca on nonprod and of three epyc flags on prod ([#5577](https://github.com/corekraft/kore/issues/5577)) ([a8420a3](https://github.com/corekraft/kore/commit/a8420a3f7f362bc63f81892786dcefafab62b2dd))
* **ideas:** record the outcomes of two mirror flags after attempt 6 ([#5626](https://github.com/corekraft/kore/issues/5626)) ([863ac35](https://github.com/corekraft/kore/commit/863ac3581db5a39389ec78ef015539001bc96a4e))
* **ideas:** record the run 12 outcomes of fourteen flags on nonprod ([#5570](https://github.com/corekraft/kore/issues/5570)) ([3b5df4f](https://github.com/corekraft/kore/commit/3b5df4f7bfd75c600cf2672351704027159fe67c))
* **ideas:** record the SNI outcome of epyc-ingress-sni-routes ([#5614](https://github.com/corekraft/kore/issues/5614)) ([27e0ea5](https://github.com/corekraft/kore/commit/27e0ea5bb57435f43fa36f3ad7eb49935c5205c3))
* name ADRs in front matter text fields, not by number ([#5717](https://github.com/corekraft/kore/issues/5717)) ([671e18a](https://github.com/corekraft/kore/commit/671e18ab49b4294032669459236fdfb833f08beb))
* **principles:** a change activates in stages, and platform agents get their own section ([#5715](https://github.com/corekraft/kore/issues/5715)) ([f5ab4a8](https://github.com/corekraft/kore/commit/f5ab4a8daa48d91daa68601b753d9d5d279f197d))
* **principles:** agents have full autonomy, except for money ([#5732](https://github.com/corekraft/kore/issues/5732)) ([f4af26b](https://github.com/corekraft/kore/commit/f4af26b6c272dad7d2fe6894763359a11407664f))
* **principles:** applications use open standards, and data outlives its workload ([#5697](https://github.com/corekraft/kore/issues/5697)) ([084bc65](https://github.com/corekraft/kore/commit/084bc65927984287d6c9e72fa2e2d4851019b2bb))
* **principles:** deploy often from one trusted release, and a feature activates in stages ([#5701](https://github.com/corekraft/kore/issues/5701)) ([b1cefeb](https://github.com/corekraft/kore/commit/b1cefeba036639340ff2aa7dc8a83afc34aa3303))
* **principles:** each app requests its desired state from its own repository ([#5690](https://github.com/corekraft/kore/issues/5690)) ([bfa97d9](https://github.com/corekraft/kore/commit/bfa97d9b77c8ad315d848bf7453f512590cae71e))
* **principles:** fail closed refuses without proof, and stages limit the blast radius ([#5725](https://github.com/corekraft/kore/issues/5725)) ([ea39c77](https://github.com/corekraft/kore/commit/ea39c77e7789f9f526fa10ca470a4e2fa066c05b))
* **principles:** one owner domain per resource, and each domain decides with its own experts ([#5693](https://github.com/corekraft/kore/issues/5693)) ([294cf73](https://github.com/corekraft/kore/commit/294cf73ab25035ba505c6f78bc32cbcd20e6f002))
* **principles:** pin everything means each input has an exact version and a record that traces it ([#5695](https://github.com/corekraft/kore/issues/5695)) ([e012cca](https://github.com/corekraft/kore/commit/e012ccaccba485a43eaceb6f3546e58089bde004))
* **principles:** secrets live only in the secrets store ([#5710](https://github.com/corekraft/kore/issues/5710)) ([fe1078f](https://github.com/corekraft/kore/commit/fe1078f3be23f6c1cc55b808b3f9b5bd019357f9))
* **principles:** split it just works from the flag activation rule ([#5685](https://github.com/corekraft/kore/issues/5685)) ([6af2a72](https://github.com/corekraft/kore/commit/6af2a7224b1b82a805432644a3163e8ddbb6f051))
* refer to each ADR by its name, not its number ([#5716](https://github.com/corekraft/kore/issues/5716)) ([115ddbd](https://github.com/corekraft/kore/commit/115ddbd0f188c6f6369fe527b8c62c4bdce58101))
* refer to each plan by its name, not its number ([#5718](https://github.com/corekraft/kore/issues/5718)) ([470a344](https://github.com/corekraft/kore/commit/470a34454cddb38fd5bf0165f8ea017ea9b1ff8b))

## [0.70.0](https://github.com/corekraft/kore/compare/v0.69.0...v0.70.0) (2026-12-13)


### Features

* **config:** add the migration command to the Undercurrent record ([#5391](https://github.com/corekraft/kore/issues/5391)) ([2271786](https://github.com/corekraft/kore/commit/227178633985a22eed5bcf63b6f27de6fcab7696))
* **config:** apply postgresql-image-mirror to nonprod and prod, off in both ([#5404](https://github.com/corekraft/kore/issues/5404)) ([3b40826](https://github.com/corekraft/kore/commit/3b40826940aa1c8c0316c07ef240aa27d5f0a31b))
* **config:** hold the Backstage install edges behind a backstage-after-config flag ([#5433](https://github.com/corekraft/kore/issues/5433)) ([e0a1305](https://github.com/corekraft/kore/commit/e0a1305c50af24fbda98da789b6caa12787dffd5))
* **config:** name the external Gateway as a second parent of the shared route, behind a flag ([#5455](https://github.com/corekraft/kore/issues/5455)) ([b629180](https://github.com/corekraft/kore/commit/b6291807479544ac0a728e46fb6da4bc42ea9c4a))
* **config:** set gateway-namespace-marks off in the nonprod and prod overlays ([#5432](https://github.com/corekraft/kore/issues/5432)) ([20c2e76](https://github.com/corekraft/kore/commit/20c2e76d3374131916f07911f839a79005c63271))
* **golden-path:** make an Application only for a record that applies to the environment behind a flag ([#5483](https://github.com/corekraft/kore/issues/5483)) ([220cc9b](https://github.com/corekraft/kore/commit/220cc9b0beb2517cca9d63f0a4b0e8a1b446d728))
* **harness:** move the main-red guardrail to enforce ([#5383](https://github.com/corekraft/kore/issues/5383)) ([d18640e](https://github.com/corekraft/kore/commit/d18640ebc9d0a59b69b7756eb8974652bb50808f))
* **harness:** wire the measurement proof into flag activate in local ([#5396](https://github.com/corekraft/kore/issues/5396)) ([bb305ff](https://github.com/corekraft/kore/commit/bb305ffd3b8a0661aa32d0595903d8b87f16c943))
* **host:** add the epyc-ingress role, HAProxy SNI passthrough behind a flag that stays off ([#5169](https://github.com/corekraft/kore/issues/5169)) ([2d3811c](https://github.com/corekraft/kore/commit/2d3811c1abfcc1fdda2dd2b6a3e24642f8430be2))
* **host:** route epyc ingress names by an ordered list of exact and suffix matches ([#5424](https://github.com/corekraft/kore/issues/5424)) ([60bb4c6](https://github.com/corekraft/kore/commit/60bb4c6a47f6088ea09e005a34e21410ba98e97b))
* **images:** scan a public image with the plaintext scan whatever the flag holds ([#5422](https://github.com/corekraft/kore/issues/5422)) ([dd2330f](https://github.com/corekraft/kore/commit/dd2330f6291334ae196c47bc44d06eaca5ce8bb8))
* **images:** trust the new app workflow commit on nonprod and prod ([#5435](https://github.com/corekraft/kore/issues/5435)) ([1e5e9b4](https://github.com/corekraft/kore/commit/1e5e9b4a3c5a6ce4863d6c173087bc85d5a6a4e2))
* **secrets:** deliver the SealedSecret files of nonprod and prod through Argo CD behind a flag ([#5425](https://github.com/corekraft/kore/issues/5425)) ([6f97755](https://github.com/corekraft/kore/commit/6f97755c8ff3a0cc4d1f39789c31853f29498b96))


### Bug fixes

* **agents:** commit as the owner so lane commits count as the owner's contributions ([#5545](https://github.com/corekraft/kore/issues/5545)) ([7dc8efa](https://github.com/corekraft/kore/commit/7dc8efa9d97ebaa2f000c999312532116d23fa41))
* **golden-path:** hold the platform organization host behind a flag ([#5482](https://github.com/corekraft/kore/issues/5482)) ([b0c9de1](https://github.com/corekraft/kore/commit/b0c9de197fc829fba5d996b2523c07c3c37fdaa6))
* **harness:** list main-red as an enforced rule in the committed guardrail spec ([#5397](https://github.com/corekraft/kore/issues/5397)) ([af39079](https://github.com/corekraft/kore/commit/af390799a52fa8ca88bb7dd9ecdf5b4d86e4748b))
* **host:** set the epyc ingress play vars only behind epyc-ingress-play-vars ([#5449](https://github.com/corekraft/kore/issues/5449)) ([5048f93](https://github.com/corekraft/kore/commit/5048f9324a12ac6d54f408e446ac3d057f08930c))


### Documentation

* **ideas:** drop 49 settled ideas that will not be pursued ([#5405](https://github.com/corekraft/kore/issues/5405)) ([b60df9a](https://github.com/corekraft/kore/commit/b60df9a96760f380a5cb8cdd1637063ef4e5d3f3))
* **ideas:** record build once, sign once, deploy to any environment in five minutes ([#5530](https://github.com/corekraft/kore/issues/5530)) ([f3911cb](https://github.com/corekraft/kore/commit/f3911cb0d81c5d5a76eb23de6c3c17591703a5f7))
* **ideas:** record eleven ideas for running, observing and turning off apps ([#5479](https://github.com/corekraft/kore/issues/5479)) ([5a0f577](https://github.com/corekraft/kore/commit/5a0f57748f0aafebe35b5ec5a9a393d812c6773e))
* **ideas:** record five ideas for faster, unattended writers ([#5513](https://github.com/corekraft/kore/issues/5513)) ([dbd6f29](https://github.com/corekraft/kore/commit/dbd6f2960c12982e1539d7f7be0c9cb7ffc90e8c))
* **ideas:** record five ideas for platform status, safe deletes, reliability and policy ([#5524](https://github.com/corekraft/kore/issues/5524)) ([6598c06](https://github.com/corekraft/kore/commit/6598c06b8166b0e0b1c6ed7bf887cc76f8171e2a))
* **ideas:** record nine ideas for safe rollout, agent use and fleet standards ([#5502](https://github.com/corekraft/kore/issues/5502)) ([9bbb5ea](https://github.com/corekraft/kore/commit/9bbb5ea1e4d97c02a25cdd139e5ee82d1bf05a23))
* **ideas:** record six ideas for AI-built apps ([#5453](https://github.com/corekraft/kore/issues/5453)) ([0d90494](https://github.com/corekraft/kore/commit/0d904949fb3b47c10a11805b05a9be961acb38c4))
* **ideas:** record the nonprod outcomes of rehearsal 9 ([#5423](https://github.com/corekraft/kore/issues/5423)) ([fda1cea](https://github.com/corekraft/kore/commit/fda1ceab47e4429c1f6f9075bdc37c00a088d536))
* **kore-api:** decide one signed release for each app version ([#5536](https://github.com/corekraft/kore/issues/5536)) ([12fec94](https://github.com/corekraft/kore/commit/12fec948e27213fec1982ac22db9e545b88d25ef))

## [0.69.0](https://github.com/corekraft/kore/compare/v0.68.0...v0.69.0) (2026-12-13)


### Features

* **backup-bucket:** declare the stage-ledger R2 bucket beside the backup bucket ([#5017](https://github.com/corekraft/kore/issues/5017)) ([393003f](https://github.com/corekraft/kore/commit/393003f42b5f84585a107515e5f8f71c21c923e9))
* **backup:** add the clone library that copies a database into a scratch database ([#5058](https://github.com/corekraft/kore/issues/5058)) ([b0897ac](https://github.com/corekraft/kore/commit/b0897ac15930f725467540ca013596076e16aa47))
* **backup:** refuse the weekly canary drill while database-backups is off ([#5208](https://github.com/corekraft/kore/issues/5208)) ([0042b8a](https://github.com/corekraft/kore/commit/0042b8a366b910c4be2656a01159b437ec9b225f))
* **backup:** take a backup on demand with kore data backup ([#5182](https://github.com/corekraft/kore/issues/5182)) ([49f10a1](https://github.com/corekraft/kore/commit/49f10a16a927c8391cb1df5822e7c655eccef199))
* **ci:** merge origin/main into the branch before the full tests ([#5103](https://github.com/corekraft/kore/issues/5103)) ([9b4e3bc](https://github.com/corekraft/kore/commit/9b4e3bc347914a870e61abd5338202b0c2f99517)), closes [#5098](https://github.com/corekraft/kore/issues/5098)
* **cli:** wire the data backup, clone and openbao-restore handlers into data ([#5011](https://github.com/corekraft/kore/issues/5011)) ([0de231f](https://github.com/corekraft/kore/commit/0de231f701b8a4bfbfc4e2bd4177effaa3bcced2))
* **config:** add the nonprod and prod environment overlays, flags off ([#5051](https://github.com/corekraft/kore/issues/5051)) ([30bf47b](https://github.com/corekraft/kore/commit/30bf47b1912f90da88f2ee6bfe67c3a64691f6a9))
* **config:** add the refusal and the live-release warning for removing alert delivery, flag off ([#4983](https://github.com/corekraft/kore/issues/4983)) ([e78e2bd](https://github.com/corekraft/kore/commit/e78e2bd73b55c722b96822879788f3ba4d4e137f))
* **config:** check the run-time endpoint of the off-host backup target ([#5023](https://github.com/corekraft/kore/issues/5023)) ([1912d4c](https://github.com/corekraft/kore/commit/1912d4cb90ac3a29718967fdedb811f26aa60381))
* **config:** declare acme-dns01 and acme-issuers in nonprod and prod, both off ([#5297](https://github.com/corekraft/kore/issues/5297)) ([9469f33](https://github.com/corekraft/kore/commit/9469f332f8369acc704cccde4a2263da57c24326))
* **config:** declare golden-path-follow-proof off, and refuse a proof revision on prod ([#5186](https://github.com/corekraft/kore/issues/5186)) ([b75ef13](https://github.com/corekraft/kore/commit/b75ef13b2fc6dc26ba37a6853a3a4608d98dbad6))
* **config:** declare nonprod and prod in the flag catalog ([#5047](https://github.com/corekraft/kore/issues/5047)) ([c8b6de8](https://github.com/corekraft/kore/commit/c8b6de8080df196b089976b913cdbac496cb7f38))
* **config:** declare the external-gateway-static-listener flag, off in every overlay ([#5301](https://github.com/corekraft/kore/issues/5301)) ([582309c](https://github.com/corekraft/kore/commit/582309cc49751be81e99590a3a3a510f70d74d7b))
* **config:** declare the off-host backup target in nonprod and prod ([#5154](https://github.com/corekraft/kore/issues/5154)) ([ec147c9](https://github.com/corekraft/kore/commit/ec147c96b7b31a55839bdf0ea5f7bd6486f967fb))
* **config:** declare the off-host backup target in the vps overlay ([#5026](https://github.com/corekraft/kore/issues/5026)) ([d54cc2e](https://github.com/corekraft/kore/commit/d54cc2e57cc3ff85522fab4af0bf28fb94d57bc3))
* **config:** let a release file pass validation when the legacy registration names its environment ([#5173](https://github.com/corekraft/kore/issues/5173)) ([2c4ceea](https://github.com/corekraft/kore/commit/2c4ceea71bedbe237fc74a7d26000fcae47a2f53))
* **config:** let nonprod and prod name the app delivery flag, all off ([#5145](https://github.com/corekraft/kore/issues/5145)) ([d4dde52](https://github.com/corekraft/kore/commit/d4dde52a727cfda4be2539770615d42876bb0326))
* **config:** order the argocd releases by platform up behind argocd-core-sync-waves ([#5164](https://github.com/corekraft/kore/issues/5164)) ([e2afacb](https://github.com/corekraft/kore/commit/e2afacbfd46603c815889c509ace8474d6dcff4d))
* **config:** pass externalGateway.issuer through the platform-config delivery chart ([#5365](https://github.com/corekraft/kore/issues/5365)) ([2067042](https://github.com/corekraft/kore/commit/2067042123a7a6cff23809554e89c3cb5d5eb802))
* **config:** render the external Gateway's static HTTPS listener and wildcard Certificate behind external-gateway-static-listener ([#5358](https://github.com/corekraft/kore/issues/5358)) ([782f438](https://github.com/corekraft/kore/commit/782f4384e9d28f0eef4f78dbee7ec197c670cff1))
* **config:** turn seven flags on in the nonprod overlay under local clearance ([#5352](https://github.com/corekraft/kore/issues/5352)) ([a0a92e5](https://github.com/corekraft/kore/commit/a0a92e5d08220b50642fa95bdbb8f5767538b1ee))
* **config:** wire nonprod and prod into the Undercurrent record and the flag catalog, flags off ([#5133](https://github.com/corekraft/kore/issues/5133)) ([f7d5e45](https://github.com/corekraft/kore/commit/f7d5e45370c5b8bfb3b595209ce328db82a8c8ce))
* **delivery:** let a released service pull its image from ghcr.io by digest, behind a flag ([#5172](https://github.com/corekraft/kore/issues/5172)) ([d6e137a](https://github.com/corekraft/kore/commit/d6e137a0796578bb90f64fa1a166fe0d9dd62fd1))
* **delivery:** print the image digests of the build-only run ([#5043](https://github.com/corekraft/kore/issues/5043)) ([a1c5424](https://github.com/corekraft/kore/commit/a1c5424f0d7911e9578976d67cf6202cb3189c91)), closes [#4802](https://github.com/corekraft/kore/issues/4802)
* **flags:** require the static listener flag for the public Keycloak route ([#5362](https://github.com/corekraft/kore/issues/5362)) ([a264fb4](https://github.com/corekraft/kore/commit/a264fb4c5817c3e917511e5e2be54a13cb434bce))
* **golden-path:** list the Services whose migration the delivery runs ([#5308](https://github.com/corekraft/kore/issues/5308)) ([7a1531e](https://github.com/corekraft/kore/commit/7a1531e48393be192d0f83467a3566aa7176593b))
* **golden-path:** render the migrate Job of a listed service from its release file digest ([#5300](https://github.com/corekraft/kore/issues/5300)) ([c0bc4d2](https://github.com/corekraft/kore/commit/c0bc4d2e3fe06e09555ee145c684d182e6c300b7))
* **harness:** a first attempt still running is not red, and a passed full run on main clears a failed run ([#5192](https://github.com/corekraft/kore/issues/5192)) ([ee3c969](https://github.com/corekraft/kore/commit/ee3c969aa59569ba11078cc7256ddc7ccd2c5ac0))
* **harness:** accept a green nonprod run as clearance of a flag for prod ([#5156](https://github.com/corekraft/kore/issues/5156)) ([c6a8e5e](https://github.com/corekraft/kore/commit/c6a8e5e18007e8dac84cf428d78cf95e0a0ec020))
* **harness:** add the cleanup sweep's candidate plan and exclusion list ([#4915](https://github.com/corekraft/kore/issues/4915)) ([e280442](https://github.com/corekraft/kore/commit/e2804426bb874b19ab5603c05d1ed2c9d0bff5d5))
* **harness:** add the cleanup sweep's runner ([#4922](https://github.com/corekraft/kore/issues/4922)) ([7aad5e0](https://github.com/corekraft/kore/commit/7aad5e0d01176c553b35937d5d650cdc43181123))
* **harness:** add the gh-reader token command behind the gh-reader-wrapper flag ([#5106](https://github.com/corekraft/kore/issues/5106)) ([229eed5](https://github.com/corekraft/kore/commit/229eed586ca2e14967d3c2f1f2f3859b784f0aaa))
* **harness:** add the judge queue command behind the judge-queue flag ([#5021](https://github.com/corekraft/kore/issues/5021)) ([c3da58e](https://github.com/corekraft/kore/commit/c3da58e1ed10b768dc31c7cff3da183cc09469de))
* **harness:** add the judge queue pass and its GitHub and terminal ports ([#4933](https://github.com/corekraft/kore/issues/4933)) ([8c04fa3](https://github.com/corekraft/kore/commit/8c04fa31b0ea9d9a298c225183faf8ef5ade1204))
* **harness:** add the judge queue rules behind the flag judge-queue, off ([#4904](https://github.com/corekraft/kore/issues/4904)) ([4f73655](https://github.com/corekraft/kore/commit/4f736554b22fb6eb32feb66ebf7322de234cbd49))
* **harness:** add the modules that keep a pane's inline brief for restart ([#4920](https://github.com/corekraft/kore/issues/4920)) ([3455ac2](https://github.com/corekraft/kore/commit/3455ac2ca2e63144b058f3ae926b6ce13554de96))
* **harness:** add the read cache flag reader and the cached checks read ([#4971](https://github.com/corekraft/kore/issues/4971)) ([21006ad](https://github.com/corekraft/kore/commit/21006ad56aca79b1d9c6c2b2a301d0a895dd8273))
* **harness:** add the read-only kore-reader App to the identity store ([#5093](https://github.com/corekraft/kore/issues/5093)) ([fb30d78](https://github.com/corekraft/kore/commit/fb30d78e3a17e63703b6ad744b97feb66ce3bcdf))
* **harness:** close and reopen a release pull request once its refusals pass ([#4908](https://github.com/corekraft/kore/issues/4908)) ([a244a86](https://github.com/corekraft/kore/commit/a244a8635e3b7a74f15bf9b30f42885a94281b1e))
* **harness:** compare the chart renders with a toggle's flag off and on ([#4916](https://github.com/corekraft/kore/issues/4916)) ([3c95148](https://github.com/corekraft/kore/commit/3c95148d29b20c25a0fe2ec9eaee57cca98bb6e9))
* **harness:** fetch one release tag into the bare clone ([#5007](https://github.com/corekraft/kore/issues/5007)) ([48bca9f](https://github.com/corekraft/kore/commit/48bca9f0b19f43be72b5db48ffdc74972e77f5d5))
* **harness:** flag audit lists a flag that local measures as measuring, not unproven ([#4863](https://github.com/corekraft/kore/issues/4863)) ([0ecaa4d](https://github.com/corekraft/kore/commit/0ecaa4d30c41f74e8952ffc39cd6736bc7122ba8))
* **harness:** judge checks that a full run merged main, audit first ([#5107](https://github.com/corekraft/kore/issues/5107)) ([4d9f22f](https://github.com/corekraft/kore/commit/4d9f22f3c4d4eb767a77478114011e1e9510c441))
* **harness:** keep judge items off kore-agents while judge-queue is on ([#4903](https://github.com/corekraft/kore/issues/4903)) ([9bb083c](https://github.com/corekraft/kore/commit/9bb083c6c6197d098dc82d5af2094197a79b7478))
* **harness:** read pr checks from the read cache while github-read-cache is on ([#5024](https://github.com/corekraft/kore/issues/5024)) ([2eaaab3](https://github.com/corekraft/kore/commit/2eaaab33149418c619ba6e57276d879986ceaa63))
* **harness:** read the component reach from the base catalog and the head sources ([#5052](https://github.com/corekraft/kore/issues/5052)) ([79131a2](https://github.com/corekraft/kore/commit/79131a29805b1aeb419c679f17f77505bd073dcf)), closes [#4403](https://github.com/corekraft/kore/issues/4403)
* **harness:** refuse a judge spawn off the judge host while judge-queue is on ([#4917](https://github.com/corekraft/kore/issues/4917)) ([0b653b2](https://github.com/corekraft/kore/commit/0b653b2dc5e4a1f3a7dc6f3cc58672142ed8d9f3))
* **harness:** refuse a merge while a push run of main is red ([#5109](https://github.com/corekraft/kore/issues/5109)) ([7c139b8](https://github.com/corekraft/kore/commit/7c139b8945dfa709f65a15a07e65e86dc51c5ab6))
* **harness:** send the judge identity to the judge host through kore-vps ([#4918](https://github.com/corekraft/kore/issues/4918)) ([2db5d6b](https://github.com/corekraft/kore/commit/2db5d6b3956062d4781818be1e24020deca4b341))
* **harness:** the read cache poll reads each check's name, outcome and URL ([#4924](https://github.com/corekraft/kore/issues/4924)) ([bbddffc](https://github.com/corekraft/kore/commit/bbddffc8249c347adf12af40332acbeecc5c0f2c))
* **harness:** turn gh-reader-wrapper on in local ([#5207](https://github.com/corekraft/kore/issues/5207)) ([8a31b8a](https://github.com/corekraft/kore/commit/8a31b8a91be1807ba8658bb0a5ee8d192714a88b))
* **harness:** turn judge-merged-result on in local ([#5191](https://github.com/corekraft/kore/issues/5191)) ([83d6a46](https://github.com/corekraft/kore/commit/83d6a46b99ebb0dc31a1a39d4090d43ab6b21088))
* **harness:** turn main-red-gate on in local ([#5204](https://github.com/corekraft/kore/issues/5204)) ([5603613](https://github.com/corekraft/kore/commit/56036130a05e63c0ba373f97b715079a9303df68))
* **harness:** turn verdict-carry on in local ([#5128](https://github.com/corekraft/kore/issues/5128)) ([6c60ffa](https://github.com/corekraft/kore/commit/6c60ffa733a4c08ddc950471dab63ff91ddbf9a5)), closes [#5097](https://github.com/corekraft/kore/issues/5097)
* **host-node:** build kore-epyc with prod, non-prod and agent runner VMs ([#4945](https://github.com/corekraft/kore/issues/4945)) ([08abe3e](https://github.com/corekraft/kore/commit/08abe3e5d42920808beb5003f7ef09a59582560a))
* **host:** accept public TCP 80 and 443 on kore-epyc behind a flag ([#5146](https://github.com/corekraft/kore/issues/5146)) ([8bbf5d0](https://github.com/corekraft/kore/commit/8bbf5d068b97bb8b8410ae723fcfe7a1ec2700d4))
* **host:** install k3s on kore-prod and kore-nonprod from the kore-epyc playbook ([#4977](https://github.com/corekraft/kore/issues/4977)) ([8e78ce9](https://github.com/corekraft/kore/commit/8e78ce977e8c7958bc1cd69d826739027481ce1f))
* **hosts:** install hc for debian on kore-agents and the agent runner ([#4975](https://github.com/corekraft/kore/issues/4975)) ([786cf88](https://github.com/corekraft/kore/commit/786cf88d12bc7844424c8d30270f90ad93adacc9))
* **hosts:** install pipx, age and sops from the agents role, leave the age key alone ([#5022](https://github.com/corekraft/kore/issues/5022)) ([4987d5a](https://github.com/corekraft/kore/commit/4987d5a500d85666fbddbbb6ff1de66d5f1ef69c))
* **images:** add the image scan ignore contract and the scanner pins ([#5033](https://github.com/corekraft/kore/issues/5033)) ([12370ed](https://github.com/corekraft/kore/commit/12370ede4132572b19e04cbdb720bc68f57c539e))
* **images:** add the verify-release command for a release file ([#5180](https://github.com/corekraft/kore/issues/5180)) ([7a293a7](https://github.com/corekraft/kore/commit/7a293a7a592e4feaffe86acb6708d8eec5a83f40))
* **images:** give each golden-path app namespace the registry read secret from platform up ([#5075](https://github.com/corekraft/kore/issues/5075)) ([af1fe97](https://github.com/corekraft/kore/commit/af1fe9761b2c6fbfdd5946ba819c945c001ddacd))
* **images:** let an app image declare itself public behind the plaintext scan ([#5179](https://github.com/corekraft/kore/issues/5179)) ([5bc4b71](https://github.com/corekraft/kore/commit/5bc4b7124cb2be0ab3e4c500dca089fe8756cd51))
* **images:** refuse an app image lock while golden-path-app-images is off ([#5053](https://github.com/corekraft/kore/issues/5053)) ([c3ec951](https://github.com/corekraft/kore/commit/c3ec951cfbc5c1890ddb14e252550ee3e5d2890b))
* **images:** verify each digest of a release file with cosign ([#5176](https://github.com/corekraft/kore/issues/5176)) ([dc7ee0c](https://github.com/corekraft/kore/commit/dc7ee0ce6b32e226fd989d932c34035a16786e1c))
* **images:** verify-release checks the app workflow subject on nonprod and prod ([#5359](https://github.com/corekraft/kore/issues/5359)) ([d16c12c](https://github.com/corekraft/kore/commit/d16c12c5a95b577b74e6bf0315d6905f4d581319))
* **infra:** deliver the gh reader wrapper through the agents role ([#5126](https://github.com/corekraft/kore/issues/5126)) ([27ce90a](https://github.com/corekraft/kore/commit/27ce90aab594a932c44c4a854ba4869f1235a4e1))
* **infra:** set the agent's git identity in the agents role ([#5307](https://github.com/corekraft/kore/issues/5307)) ([15f8d4f](https://github.com/corekraft/kore/commit/15f8d4f1a98b457ebc3d5accbb7aaa49d5bc4ce9))
* **kore:** encrypt local Secrets in the k3d datastore behind a new flag ([#4967](https://github.com/corekraft/kore/issues/4967)) ([e0c8771](https://github.com/corekraft/kore/commit/e0c8771dbaa6980d038caa132dfff01496992a5b))
* **kore:** gate the Service slo block behind service-slo-field ([#5040](https://github.com/corekraft/kore/issues/5040)) ([03891c8](https://github.com/corekraft/kore/commit/03891c8586af188a89215a5fe255244d9553d177))
* **kore:** let the golden-path revision follow a proof branch behind golden-path-follow-proof ([#5355](https://github.com/corekraft/kore/issues/5355)) ([d7322bb](https://github.com/corekraft/kore/commit/d7322bbb629954661471fa893fecde2452b96a04))
* **kore:** let the golden-path revision follow main behind golden-path-follow-main ([#5152](https://github.com/corekraft/kore/issues/5152)) ([98ad201](https://github.com/corekraft/kore/commit/98ad201e89ab2935546b6fd7242960af4836531b))
* **kore:** print a digest pull request from a complete release lock set ([#5163](https://github.com/corekraft/kore/issues/5163)) ([879e760](https://github.com/corekraft/kore/commit/879e760b042287683890b87920849b6c8144109c))
* **kore:** refuse a Service slo objective outside 0 to 100 while service-slo-field is on ([#5069](https://github.com/corekraft/kore/issues/5069)) ([517e7b8](https://github.com/corekraft/kore/commit/517e7b8170edbd0d6965ca5c7d8d533e3de73020))
* **observability:** add the notify-only probe-failure alert rule behind service-probes ([#5044](https://github.com/corekraft/kore/issues/5044)) ([de2d32c](https://github.com/corekraft/kore/commit/de2d32c0b2ba58d5ea57cb7972e4e51f3097b82b))
* **observability:** declare a probe target per registered Service in the service-probes chart ([#5005](https://github.com/corekraft/kore/issues/5005)) ([ac2c5fe](https://github.com/corekraft/kore/commit/ac2c5fe8d7eff7b5c3255e601e64bf720a658ab9))
* **platform-config:** give the backup job a freshness namespace, a ServiceAccount and a Role ([#5062](https://github.com/corekraft/kore/issues/5062)) ([d523bdb](https://github.com/corekraft/kore/commit/d523bdbb485a8fdbd39fca1e899933bd0ad8bdec))
* **platform-dns:** render the platform-dns chart without a Helm lookup ([#5305](https://github.com/corekraft/kore/issues/5305)) ([2d8abe6](https://github.com/corekraft/kore/commit/2d8abe665e066d1dddfeccf25db6644bb0e0aca2))
* **platform-keycloak:** add the keycloak-public route behind keycloak-public-route ([#5206](https://github.com/corekraft/kore/issues/5206)) ([3aec481](https://github.com/corekraft/kore/commit/3aec4819ec3301ac32e744dad4c2ad881ee61629))
* **platform:** accept a ClusterIP gateway Service behind gateway-cluster-ip ([#5312](https://github.com/corekraft/kore/issues/5312)) ([b444bf4](https://github.com/corekraft/kore/commit/b444bf4f5e43a2fa58cdcc948540ec13cf418f96))
* **platform:** build each hostname's chain rows with stub links ([#5010](https://github.com/corekraft/kore/issues/5010)) ([f21bc10](https://github.com/corekraft/kore/commit/f21bc10dea037cb400e1f3aa7ecc23ff91a466d7))
* **platform:** keep the live alert delivery in platform up, flag off ([#4909](https://github.com/corekraft/kore/issues/4909)) ([387d12b](https://github.com/corekraft/kore/commit/387d12b167c1f474ec88874a1754fe859d224c11))
* **platform:** label each release that the on-host run adds, flag off ([#4910](https://github.com/corekraft/kore/issues/4910)) ([b3a88cd](https://github.com/corekraft/kore/commit/b3a88cdfccf545a341bfc82ab34b37d434d62665))
* **platform:** pass the remove-alert-delivery option down platform up, flag off ([#4932](https://github.com/corekraft/kore/issues/4932)) ([666b5d0](https://github.com/corekraft/kore/commit/666b5d094b9cc75c257ef3c25c17172a0baff143))
* **platform:** print one offline hash of the platform-dns render per environment ([#5008](https://github.com/corekraft/kore/issues/5008)) ([a369b54](https://github.com/corekraft/kore/commit/a369b54f83e7f5159e42932526bb7bb30e4aeb7e))
* **platform:** read each claimed hostname's ListenerSet link ([#5006](https://github.com/corekraft/kore/issues/5006)) ([29f64f0](https://github.com/corekraft/kore/commit/29f64f06852a400075f9f5f55a7a42b7004cd919))
* **platform:** remove or report each off release in an on-host run, flag off ([#4929](https://github.com/corekraft/kore/issues/4929)) ([8e8e9ce](https://github.com/corekraft/kore/commit/8e8e9cef76e33e04a13e41c1f11bbe3d21d627e8))
* **secrets:** add the sealed-secrets component behind a flag off in nonprod and prod ([#5201](https://github.com/corekraft/kore/issues/5201)) ([1843236](https://github.com/corekraft/kore/commit/1843236e2dea4f7dbb48c8ac33617d6d9548d256))
* **suborgs:** gate the record organization host behind a local flag ([#5015](https://github.com/corekraft/kore/issues/5015)) ([7347804](https://github.com/corekraft/kore/commit/73478049818d422a233d17750434114e816b7919))
* **tofu:** add the wildcard records that point platform names at the ingress address ([#5291](https://github.com/corekraft/kore/issues/5291)) ([03a7e49](https://github.com/corekraft/kore/commit/03a7e4967e7ae534dcafa554bb46cf51b995b0b7))


### Bug fixes

* **agents:** flag a definition that calls a tool its tools line omits ([#4996](https://github.com/corekraft/kore/issues/4996)) ([87e858e](https://github.com/corekraft/kore/commit/87e858e5ae34d03618e3889281fe8a832b4fab7d))
* **certificates:** render a claimed name's Certificate only while service-listener-sets is on ([#4991](https://github.com/corekraft/kore/issues/4991)) ([836dcd1](https://github.com/corekraft/kore/commit/836dcd1ea852b4e24698a67cb8e189c11c207660))
* **harness:** follow only the re-exports that hold a needed name in the precheck flag constant read ([#5025](https://github.com/corekraft/kore/issues/5025)) ([3d53e7a](https://github.com/corekraft/kore/commit/3d53e7a3dd7785cdacc74a02704a343efffa7c81))
* **harness:** let a host dry run pass new units and point the key read at Ansible ([#5095](https://github.com/corekraft/kore/issues/5095)) ([2b93d6b](https://github.com/corekraft/kore/commit/2b93d6ba5df40c68694ad5fa12125a46e36cfc0a))
* **harness:** name the evidence decision by title and link in the skip texts ([#5310](https://github.com/corekraft/kore/issues/5310)) ([a74587d](https://github.com/corekraft/kore/commit/a74587d4dbc86052ed7f6238a71cc782d773da5c))
* **harness:** queue merge reads the integration check when its gate is on ([#4999](https://github.com/corekraft/kore/issues/4999)) ([4045b0c](https://github.com/corekraft/kore/commit/4045b0cd9b4140a47edcb204108022733057b844))
* **harness:** rank the merge queue by GitHub data when the host has no bd workspace ([#5016](https://github.com/corekraft/kore/issues/5016)) ([9b83cbc](https://github.com/corekraft/kore/commit/9b83cbc4c418f98f225e16f7263e7e283be98809))
* **harness:** refuse a decision brief whose title is longer than 256 characters ([#4984](https://github.com/corekraft/kore/issues/4984)) ([0360ae2](https://github.com/corekraft/kore/commit/0360ae23bf04ceaeacf4eaffc2dcc92405f82256))
* **harness:** run the identity wizard's host key read and encrypt through mise ([#5094](https://github.com/corekraft/kore/issues/5094)) ([1da6d8a](https://github.com/corekraft/kore/commit/1da6d8ac4d2ebbd60f06448bebe803ec31600597))
* **harness:** skip a unit start only in a dry run that writes the unit new ([#5096](https://github.com/corekraft/kore/issues/5096)) ([df2fdeb](https://github.com/corekraft/kore/commit/df2fdeb8f90e9f15eeb3209db1495f5eb405ad1f))
* **harness:** skip ledger lines of another kind and read the ledger once per judge command ([#5004](https://github.com/corekraft/kore/issues/5004)) ([8e8fa3c](https://github.com/corekraft/kore/commit/8e8fa3c810cfdb06039f484e4e5c54b0281b4da5))
* **harness:** stop the leak guard watching the vps overlay domain ([#5027](https://github.com/corekraft/kore/issues/5027)) ([0d7de14](https://github.com/corekraft/kore/commit/0d7de14b1a7a97d0204f8fc05ea37bd3bda5b541))
* **harness:** the judge trusts the Reviewer App's principles-review verdicts ([#5042](https://github.com/corekraft/kore/issues/5042)) ([16787d6](https://github.com/corekraft/kore/commit/16787d68f72ff018299005617425426a95d0f421)), closes [#5035](https://github.com/corekraft/kore/issues/5035)
* **harness:** void each barrel rule test so the type-aware lint passes ([#4959](https://github.com/corekraft/kore/issues/4959)) ([9fb3abe](https://github.com/corekraft/kore/commit/9fb3abe385c9020042567e708d2395fd4452781f)), closes [#4926](https://github.com/corekraft/kore/issues/4926)
* **host-node:** update the five vps-agents specs for the agents_loop_host role variable ([#4972](https://github.com/corekraft/kore/issues/4972)) ([5b492d9](https://github.com/corekraft/kore/commit/5b492d9e580f0581b9590d92462218ceb67f3122))
* **images:** accept the cosign 3.1.4 identity refusal text in the signer proof script ([#5343](https://github.com/corekraft/kore/issues/5343)) ([e1721c6](https://github.com/corekraft/kore/commit/e1721c60509d9e09ea206a5ad12ce91a4eb4b4d5))
* **images:** make the version tag name the signed digest ([#5292](https://github.com/corekraft/kore/issues/5292)) ([4ad59e1](https://github.com/corekraft/kore/commit/4ad59e1a7302b13057c6027fff8a475616271000))
* **platform:** read the Keycloak discovery through the gateway the portal's sign-in uses ([#4990](https://github.com/corekraft/kore/issues/4990)) ([1acd181](https://github.com/corekraft/kore/commit/1acd181b8b1f5e9ae580084ba6f755aabb609f5a))
* **platform:** refuse vps preflight when platform-dns-host-address lacks the host-address ConfigMap ([#4970](https://github.com/corekraft/kore/issues/4970)) ([6d54917](https://github.com/corekraft/kore/commit/6d549179895726535fcee85c21965ba5231cedde))


### Refactoring

* **golden-path:** add the migration refusal and move the template image lock ([#5306](https://github.com/corekraft/kore/issues/5306)) ([1cb3ae1](https://github.com/corekraft/kore/commit/1cb3ae1d0bfb9cb768336b151429ab1221b50e89))
* **harness:** move the golden-path render table into the judge ([#4923](https://github.com/corekraft/kore/issues/4923)) ([28f1d8b](https://github.com/corekraft/kore/commit/28f1d8bd3c4c714819d3695e35a67cf6f1ba4ca7))
* **images:** apply the registry read secret through one function ([#4319](https://github.com/corekraft/kore/issues/4319)) ([de52818](https://github.com/corekraft/kore/commit/de52818b048c4f6e62d01c142e4dd9d0b769d1fc))
* **kore:** read the Service schema from the helm render ([#5036](https://github.com/corekraft/kore/issues/5036)) ([5973803](https://github.com/corekraft/kore/commit/5973803578bd523552b49c3c56ed5ca2a61fb811))
* **platform:** make the platform DNS permanent and leave it out of managed-example ([#5012](https://github.com/corekraft/kore/issues/5012)) ([2bd8f9b](https://github.com/corekraft/kore/commit/2bd8f9bcf6441cc6d2207a6d5e8227bd3e19ed1d))


### Documentation

* **app-release:** decide that a managed pod pulls an app image from ghcr.io by digest ([#5153](https://github.com/corekraft/kore/issues/5153)) ([b2a4250](https://github.com/corekraft/kore/commit/b2a4250796e0dc5c2da639737c695933d2a13ae8)), closes [#5149](https://github.com/corekraft/kore/issues/5149)
* **capabilities:** rewrite three capability statuses that the nonprod and prod catalog entries made stale ([#5087](https://github.com/corekraft/kore/issues/5087)) ([e5c6e9a](https://github.com/corekraft/kore/commit/e5c6e9a50d8d78b3307d321bfc873caea7fac555))
* **context-map:** move the four dormant domain parts to linked files ([#5028](https://github.com/corekraft/kore/issues/5028)) ([275f05f](https://github.com/corekraft/kore/commit/275f05f2e8a70fdc92d9c4b59d97fea4fa690d47))
* **context-map:** move the shared terms from Operator portal to Kore CLI ([#5029](https://github.com/corekraft/kore/issues/5029)) ([2024478](https://github.com/corekraft/kore/commit/2024478a574e0c1b73e00e99d7c0a58efb9d5531)), closes [#4937](https://github.com/corekraft/kore/issues/4937)
* **decisions:** record OpenFGA as a read model of the Organization tree ([#5073](https://github.com/corekraft/kore/issues/5073)) ([b92ec5e](https://github.com/corekraft/kore/commit/b92ec5e8e66c02bd46d469a376e17ff2482af4f8))
* **decisions:** record the public name decisions for nonprod and prod ([#5177](https://github.com/corekraft/kore/issues/5177)) ([f31a9a1](https://github.com/corekraft/kore/commit/f31a9a1fab72b7c52c2be00485e7cc1f0a774f96))
* **domains:** move flags, app model and product lanes out of the context map ([#5032](https://github.com/corekraft/kore/issues/5032)) ([b1ad28b](https://github.com/corekraft/kore/commit/b1ad28b9a35458ca0bc0431f40c53d877cdbb438))
* **domains:** move terms with two meanings out of the context map ([#5030](https://github.com/corekraft/kore/issues/5030)) ([8d8bdd0](https://github.com/corekraft/kore/commit/8d8bdd0806830236a818118d818220f12463cac5))
* **evidence-activation:** record that a live proof on kore-nonprod turns the flag on in kore-prod too ([#5155](https://github.com/corekraft/kore/issues/5155)) ([13f4154](https://github.com/corekraft/kore/commit/13f41545bf1ad50dd08f4e52c3ce40da7f29c947))
* **factory:** list the marker readers outside the known-accounts filter ([#4892](https://github.com/corekraft/kore/issues/4892)) ([36b64b6](https://github.com/corekraft/kore/commit/36b64b66bf7f2cbb3225d5e765ef8cbfa3ab6a46))
* **factory:** record the gh reader wrapper decision and document the reader poll ([#5104](https://github.com/corekraft/kore/issues/5104)) ([8aeb677](https://github.com/corekraft/kore/commit/8aeb677c255ef567b082b11db859d8514e8cde27))
* **host-node:** record that a green run on kore-nonprod counts as proof of a flag ([#4986](https://github.com/corekraft/kore/issues/4986)) ([cd61981](https://github.com/corekraft/kore/commit/cd619810dd6d173055d71e255d1849b87d802fb0))
* **ideas:** file five retro findings of 2026-12-12 as harness ideas ([#4944](https://github.com/corekraft/kore/issues/4944)) ([e80331a](https://github.com/corekraft/kore/commit/e80331ae9181b9cafbed28cecedf79835f51d6fa))
* **ideas:** file the idea to send known GitHub reads to kore-reader ([#5147](https://github.com/corekraft/kore/issues/5147)) ([ce9a1dd](https://github.com/corekraft/kore/commit/ce9a1dd234b4fb5d6e00049a0530b56567219d2f))
* **ideas:** record release-gate clearance ideas for six local flags ([#5200](https://github.com/corekraft/kore/issues/5200)) ([f6d825e](https://github.com/corekraft/kore/commit/f6d825e0be4e47abeadb86e35a444fc817fd455f))
* **ideas:** record the judge-close-tickets and judge-integration-check ideas ([#4914](https://github.com/corekraft/kore/issues/4914)) ([2f5d6a2](https://github.com/corekraft/kore/commit/2f5d6a286afd6b43911e27dc3f6379fd4cfacb3e))
* **ideas:** record the release-gate clearance of platform-shared-gateway from local proof ([#5205](https://github.com/corekraft/kore/issues/5205)) ([706dc6f](https://github.com/corekraft/kore/commit/706dc6fd9d74ba4765184153b7c6f827d31c575a))
* **images:** record the image scanning choice of Syft and Grype, audit first ([#4976](https://github.com/corekraft/kore/issues/4976)) ([6160b6b](https://github.com/corekraft/kore/commit/6160b6bfbf244b8ecd07af81942f6cb6f055a189))
* **images:** record warn mode and the SBOM predicate type in the scanning ADR ([#5001](https://github.com/corekraft/kore/issues/5001)) ([2660deb](https://github.com/corekraft/kore/commit/2660deba0716d24a40f177206e59bfc1706f33bb))
* **kore-api:** add the kore-api domain folder and its row in the context map ([#5313](https://github.com/corekraft/kore/issues/5313)) ([cd78c0d](https://github.com/corekraft/kore/commit/cd78c0d484a4945e32d5618db67caa04a971005a))
* **kore-api:** keep tenant state in PostgreSQL and limit the repository rule ([#5344](https://github.com/corekraft/kore/issues/5344)) ([9adab10](https://github.com/corekraft/kore/commit/9adab10a4aedd79ecdb996682a0f66d59da679a2))
* **kore-api:** record the Kore API decisions as proposed ADRs ([#5353](https://github.com/corekraft/kore/issues/5353)) ([302e52f](https://github.com/corekraft/kore/commit/302e52fa5133daf4a8a584b122a8006342c92494))
* move the platform vision board to corekraft/kore-vision ([#4965](https://github.com/corekraft/kore/issues/4965)) ([54983de](https://github.com/corekraft/kore/commit/54983de109618a79573c60b678cb5b03d262b41f))
* **operations:** add the real Undercurrent app checks ([#5142](https://github.com/corekraft/kore/issues/5142)) ([2ec04b7](https://github.com/corekraft/kore/commit/2ec04b7c1c50ed771f0f222256e454b8610f67e8))
* **operations:** add the sign-in check to the Undercurrent real app checks ([#5252](https://github.com/corekraft/kore/issues/5252)) ([e8cd9ae](https://github.com/corekraft/kore/commit/e8cd9aea8fef68d2d7fcf3035dbe85edd6f70705))
* **operations:** add the Undercurrent level 1 checks runbook ([#5129](https://github.com/corekraft/kore/issues/5129)) ([bceb2ec](https://github.com/corekraft/kore/commit/bceb2ecba65e48c746036b23e6c73dd04eb0d0bc))
* **secrets:** record the k3s on-disk Secrets key as a second exception ([#4962](https://github.com/corekraft/kore/issues/4962)) ([fdfe67b](https://github.com/corekraft/kore/commit/fdfe67b4cce5ae27cad40a2af04bcee7c71bb3ef))
* **secrets:** record the projected token and name each decision by title ([#4995](https://github.com/corekraft/kore/issues/4995)) ([1f28d39](https://github.com/corekraft/kore/commit/1f28d39fb119194f3f7ea8e98ff41f529c4bb859))
* **signals-alerts:** decide how Service SLO alerts are generated ([#4997](https://github.com/corekraft/kore/issues/4997)) ([6238ffe](https://github.com/corekraft/kore/commit/6238ffe007ba55440d3cd7d059c0192addf147ca))
* **suborgs:** name a Service field's owner and its negative test ([#5048](https://github.com/corekraft/kore/issues/5048)) ([9c5d922](https://github.com/corekraft/kore/commit/9c5d922e2bbd42af1696124fda32e9e3ba4629f4))
* **telemetry:** record the OBI facts and the flagged DaemonSet decision ([#5079](https://github.com/corekraft/kore/issues/5079)) ([ac46f22](https://github.com/corekraft/kore/commit/ac46f221ce1180be7c5aceda6cda97750329c49b))

## [0.68.0](https://github.com/corekraft/kore/compare/v0.67.0...v0.68.0) (2026-12-11)


### Features

* **config:** check the platform DNS node port against the port table ([#4826](https://github.com/corekraft/kore/issues/4826)) ([676d9cc](https://github.com/corekraft/kore/commit/676d9cc1f45029480a7a4f139c01744610c92d2f))
* **flow:** expose the proof-activation wait per environment as a numeric flow metric ([#4888](https://github.com/corekraft/kore/issues/4888)) ([4120bd7](https://github.com/corekraft/kore/commit/4120bd7f73da4a9e7f0b2769341dce72659fded5))
* **golden-path:** call the app image check from reconcile behind golden-path-app-images ([#4868](https://github.com/corekraft/kore/issues/4868)) ([e956431](https://github.com/corekraft/kore/commit/e9564318ff4262ce872cd3fed372ca9dae21c975))
* **guard:** warn a writer's bare gh comment, which carries no sender line ([#4850](https://github.com/corekraft/kore/issues/4850)) ([b1596a2](https://github.com/corekraft/kore/commit/b1596a200a244ee005b6b592719d958841b0274a))
* **harness:** check each flag an expand PR adds has a verified outcome ([#4841](https://github.com/corekraft/kore/issues/4841)) ([3dc9498](https://github.com/corekraft/kore/commit/3dc94989a0ff7cd4554058fe7ccb3e902ab50e6c))
* **harness:** judge expand-proof posts the expand proof once its facts hold ([#4866](https://github.com/corekraft/kore/issues/4866)) ([000c2cc](https://github.com/corekraft/kore/commit/000c2ccf4db49b56d26be17dfb5865db7ee0f493))
* **harness:** keep the GitHub facts of a commit in a store of the host updater ([#4833](https://github.com/corekraft/kore/issues/4833)) ([09bc1e5](https://github.com/corekraft/kore/commit/09bc1e5067a93d8bafc4e0f092e121c803428de9))
* **harness:** name the open activation ticket as the predecessor of a cleanup ticket ([#4878](https://github.com/corekraft/kore/issues/4878)) ([0f4eab9](https://github.com/corekraft/kore/commit/0f4eab977f017716e7cf3b98bb2e3ff23ef6f1f4))
* **harness:** open a cleanup ticket when flag activate turns a flag on in local ([#4880](https://github.com/corekraft/kore/issues/4880)) ([2cf626e](https://github.com/corekraft/kore/commit/2cf626e0f1ab5199fdd918d327f4c6053bd9f572))
* **harness:** pr evidence adds a writer's author line before the evidence workflow starts ([#4828](https://github.com/corekraft/kore/issues/4828)) ([1e552f2](https://github.com/corekraft/kore/commit/1e552f2934fd2f60fa59499704515d0bb102cd7a))
* **harness:** read the rollout stop labels and the newest release ([#4817](https://github.com/corekraft/kore/issues/4817)) ([c0e86d9](https://github.com/corekraft/kore/commit/c0e86d93a12ae4b0b07d54693eb696f61ff97091))
* **harness:** record a measurement proof on a flag activation ([#4838](https://github.com/corekraft/kore/issues/4838)) ([89c237c](https://github.com/corekraft/kore/commit/89c237caa386966fed9bd8ad1eafea47b4c95281))
* **harness:** record a merge-run activation as pending until its outcome ([#4874](https://github.com/corekraft/kore/issues/4874)) ([3143280](https://github.com/corekraft/kore/commit/31432806ec598060952593b73307012c44dbdadb))
* **harness:** refuse a judge flag gate that names an outside file, an unsafe template or an unreadable overlay ([#4840](https://github.com/corekraft/kore/issues/4840)) ([231650b](https://github.com/corekraft/kore/commit/231650b69d7078190df53fa79d098aa1eeab8257))
* **harness:** refuse a release pull request's checks before its reopen is built ([#4873](https://github.com/corekraft/kore/issues/4873)) ([0ec39f9](https://github.com/corekraft/kore/commit/0ec39f94f7701b1cc8d9e9caf8451e106b190645))
* **harness:** release a brief whose only cost is zero behind a flag ([#4869](https://github.com/corekraft/kore/issues/4869)) ([e534b41](https://github.com/corekraft/kore/commit/e534b4141ce591f18b3b0c0591e2c0458d166d60))
* **harness:** search for and open a flag cleanup ticket on GitHub ([#4857](https://github.com/corekraft/kore/issues/4857)) ([680c0d4](https://github.com/corekraft/kore/commit/680c0d4b2a1ea93801de61319d9bcf98b81a864e))
* **harness:** skip a role launch prompt in retro correction counts ([#4897](https://github.com/corekraft/kore/issues/4897)) ([892df68](https://github.com/corekraft/kore/commit/892df68e0e6edef2908d248641cbcb2769122f87))
* **harness:** tag each identity chart toggle with its flag ([#4829](https://github.com/corekraft/kore/issues/4829)) ([d620bcb](https://github.com/corekraft/kore/commit/d620bcb4b150b74e2bf68a76287a0833ccdf102a))
* **harness:** wire the verdict carry into the principles review and challenger callers ([#4807](https://github.com/corekraft/kore/issues/4807)) ([a0b31e4](https://github.com/corekraft/kore/commit/a0b31e4c0f2dc30f4dd147fd8e1fe5f190b49293))
* **kotlin-bff:** describe the app's /api routes in an OpenAPI contract that a test checks ([#4851](https://github.com/corekraft/kore/issues/4851)) ([a517e05](https://github.com/corekraft/kore/commit/a517e051cb3b78c4e017947e02707d2191f55bd5))
* **observability:** add the service-probes chart behind its flag ([#4842](https://github.com/corekraft/kore/issues/4842)) ([8e2e829](https://github.com/corekraft/kore/commit/8e2e829b93380d7952a1bd6b70fd75823d718cc7))
* **platform:** add the flag platform-alert-keep, off ([#4822](https://github.com/corekraft/kore/issues/4822)) ([3b18069](https://github.com/corekraft/kore/commit/3b18069a5b3c4731cc24b7d1ac6beeebf0c8e443))
* **platform:** name the masked logs of pods not ready when a release fails ([#4843](https://github.com/corekraft/kore/issues/4843)) ([e10b84e](https://github.com/corekraft/kore/commit/e10b84e1533a0f1d1f0086f4cb978fbe1ac2b898)), closes [#1701](https://github.com/corekraft/kore/issues/1701)
* **platform:** pass the on-host option down the platform reconcile, flag off ([#4901](https://github.com/corekraft/kore/issues/4901)) ([576fbdf](https://github.com/corekraft/kore/commit/576fbdf9c68ca43c7eab3a325369d117d5b4b788)), closes [#4885](https://github.com/corekraft/kore/issues/4885)
* **platform:** read the live alert email settings behind platform-alert-keep ([#4898](https://github.com/corekraft/kore/issues/4898)) ([8079717](https://github.com/corekraft/kore/commit/8079717339e160b7ba8688ffec524b22f6a921f5))
* **platform:** select the off releases that a rollout can remove ([#4847](https://github.com/corekraft/kore/issues/4847)) ([b0fcb93](https://github.com/corekraft/kore/commit/b0fcb93d4aca2442770c339d383db2db73fecb4a))
* **policy:** audit the disruption budget and the autoscaled replica count ([#4846](https://github.com/corekraft/kore/issues/4846)) ([8a00466](https://github.com/corekraft/kore/commit/8a0046628b5c34a533f0980c15dd1d03811091e7))
* **vps:** turn on the acme-dns01 flag in the vps overlay ([#4864](https://github.com/corekraft/kore/issues/4864)) ([dce6a85](https://github.com/corekraft/kore/commit/dce6a85b34034ddff56fbec53f14592bde5c9c07))


### Bug fixes

* **ci:** install the harness tier and gator and promtool for evidence runs ([#4849](https://github.com/corekraft/kore/issues/4849)) ([884911c](https://github.com/corekraft/kore/commit/884911c9bf9902a5a2754ff06e60861326742734))
* **config:** update the integration specs that assume acme-dns01 is off in vps ([#4875](https://github.com/corekraft/kore/issues/4875)) ([2a70ad0](https://github.com/corekraft/kore/commit/2a70ad06e4d1b3b6d7a7f4f5181fef25239e0a62))
* **harness:** a guard fault exits 2 so a call it cannot judge is blocked ([#4836](https://github.com/corekraft/kore/issues/4836)) ([f9c7426](https://github.com/corekraft/kore/commit/f9c7426d7b0fb57ab9cb2c5a3b41453c11430d5f))
* **harness:** compile the guard hook through a compile cache ([#4876](https://github.com/corekraft/kore/issues/4876)) ([185ef28](https://github.com/corekraft/kore/commit/185ef280ce3a28a71fc4afbbe0c2eb7f599626e3))
* **harness:** count a slash command sent as text blocks in the retro scan ([#4854](https://github.com/corekraft/kore/issues/4854)) ([186a4ef](https://github.com/corekraft/kore/commit/186a4ef00e91976057a30b7b717b5558ede081d3))
* **harness:** install the harness dependencies for a change under .claude, AGENTS.md and the PR template ([#4882](https://github.com/corekraft/kore/issues/4882)) ([770d52b](https://github.com/corekraft/kore/commit/770d52ba3ebc02b26eb43f206ceb64e150f79b35))
* **harness:** judge the evidence workflow as tooling ([#4860](https://github.com/corekraft/kore/issues/4860)) ([5c37f83](https://github.com/corekraft/kore/commit/5c37f83a323f74ed156f801002a532814ba6d3fc))
* **harness:** judge-ci refuses a head whose integration check did not pass ([#4839](https://github.com/corekraft/kore/issues/4839)) ([72beaa9](https://github.com/corekraft/kore/commit/72beaa90d546453c74f73c8ee11bc4aef1ae41de))
* **harness:** keep the ticket close going, and move the merge verdict helpers ([#4804](https://github.com/corekraft/kore/issues/4804)) ([84a6db0](https://github.com/corekraft/kore/commit/84a6db00e1bf8e3babc38860047034baafd0f2f4))
* **harness:** the advisor escalates only money and the charter ([#4890](https://github.com/corekraft/kore/issues/4890)) ([9775f29](https://github.com/corekraft/kore/commit/9775f29f1ab07ec631a9204964b0e09ceb4546eb)), closes [#3880](https://github.com/corekraft/kore/issues/3880)
* **integration:** declare retired flags in the feature spec maps ([#4872](https://github.com/corekraft/kore/issues/4872)) ([44d673a](https://github.com/corekraft/kore/commit/44d673a5dbfb5155ba697a19a73dfdeb839496bf))
* **kore:** accept the vps platform domain for acme-dns01 and issue vps wildcards from production ([#4844](https://github.com/corekraft/kore/issues/4844)) ([33fa86f](https://github.com/corekraft/kore/commit/33fa86f20185b799a5a9f491f4869da0c6f79036))
* **observability:** reload Prometheus when the disk rules ConfigMap changes ([#4458](https://github.com/corekraft/kore/issues/4458)) ([9ac1732](https://github.com/corekraft/kore/commit/9ac1732d51446e9b31180d170e2f96ca202be8a6))
* **platform:** keep the shared-session database claim through a prune ([#4891](https://github.com/corekraft/kore/issues/4891)) ([b66f863](https://github.com/corekraft/kore/commit/b66f863b2236fcb9f6d2e485eba3a480e40950b6))
* **platform:** make the mirror and recovery readers honor valuesFlags ([#4808](https://github.com/corekraft/kore/issues/4808)) ([10639fb](https://github.com/corekraft/kore/commit/10639fb9910db198486830289ecf64f1ecb66d85))


### Performance

* **harness:** route the guard hook through the guard-only bundle ([#4793](https://github.com/corekraft/kore/issues/4793)) ([6dd285b](https://github.com/corekraft/kore/commit/6dd285b7da538b44c5e382e8862b8e7ffd4e3e8e))


### Refactoring

* **harness:** move the argv reader and the live pane reader out of their modules ([#4900](https://github.com/corekraft/kore/issues/4900)) ([677b6af](https://github.com/corekraft/kore/commit/677b6afbafa66e97f2dfa673d41d94c110498b93))
* **harness:** move the tick heartbeat read to the status command ([#4858](https://github.com/corekraft/kore/issues/4858)) ([46d0b83](https://github.com/corekraft/kore/commit/46d0b8303d7f6feba9d1ae74ec6cc35c9f7dfc7d))


### Documentation

* **evidence-activation:** record that local turns a harness flag on to measure it ([#4889](https://github.com/corekraft/kore/issues/4889)) ([c210bea](https://github.com/corekraft/kore/commit/c210beaf29bab49e7b2ba1ba6ab18cdd10d9d878))
* **factory:** correct the judge upstream gate record and its idea ([#4814](https://github.com/corekraft/kore/issues/4814)) ([3bfac70](https://github.com/corekraft/kore/commit/3bfac70d8049513c47a793bb3776273d538bb12f))
* **factory:** record the judge render gate for a one-chart feature-flagged edit ([#4835](https://github.com/corekraft/kore/issues/4835)) ([4f37dc7](https://github.com/corekraft/kore/commit/4f37dc7c30aacee6a45dd935624210560d869c85))
* **ideas:** record the confirmed acme-dns01 proof on kore-vps ([#4831](https://github.com/corekraft/kore/issues/4831)) ([bcb57ef](https://github.com/corekraft/kore/commit/bcb57ef05c6d0cc5958cbd4dc2042cbd7e768f60))
* **mesh-security:** add a threat model that maps each threat to its capability ([#4895](https://github.com/corekraft/kore/issues/4895)) ([e402aaa](https://github.com/corekraft/kore/commit/e402aaab3b2b92b6a3e3cef13fba5cffad7ef6a6))
* **names-certificates:** point the vps and domain decisions at their refinements ([#4902](https://github.com/corekraft/kore/issues/4902)) ([526826a](https://github.com/corekraft/kore/commit/526826a8711dbb7c549158f8e4ae032b8deb006b))
* **platform:** record when the rollout timer of kore-vps removes a release ([#4861](https://github.com/corekraft/kore/issues/4861)) ([51998ab](https://github.com/corekraft/kore/commit/51998ab684c4e675f117a6c7da582778af9195c9))
* **roles:** tell the roles and the template how a no flag change proves itself ([#4879](https://github.com/corekraft/kore/issues/4879)) ([b62ed67](https://github.com/corekraft/kore/commit/b62ed679f3c740201a32a9a85c67800c67613244))
* **suborgs:** propose the ADR for an app's declared egress ([#4865](https://github.com/corekraft/kore/issues/4865)) ([1feb1ec](https://github.com/corekraft/kore/commit/1feb1ec21a12a0edd949f42b9c0b3c8ae9c27a41))
* **telemetry:** list the agentgateway series as not yet a capability ([#4896](https://github.com/corekraft/kore/issues/4896)) ([ccc1643](https://github.com/corekraft/kore/commit/ccc16430d7bf82b073229426d08b747b32fef8c2))

## [0.67.0](https://github.com/corekraft/kore/compare/v0.66.0...v0.67.0) (2026-12-11)


### Features

* **delivery:** add the build-only checks to the app images proof script ([#4781](https://github.com/corekraft/kore/issues/4781)) ([dfad59d](https://github.com/corekraft/kore/commit/dfad59dee6865ab6e8d0301be9a0fd5477a5047e))
* **eval:** save each light judge answer and add a one-case diagnostic run ([#4754](https://github.com/corekraft/kore/issues/4754)) ([162948b](https://github.com/corekraft/kore/commit/162948b2f02a51bd9c628614808ef8d5c10669d6))
* **golden-path:** verify the locked app images at apply behind golden-path-app-images ([#4766](https://github.com/corekraft/kore/issues/4766)) ([fc6386c](https://github.com/corekraft/kore/commit/fc6386c9e322e2d7541eafcd166b40e9a6895f6f))
* **harness:** accept a harness flag retired by its catalog mark as a contract step ([#4797](https://github.com/corekraft/kore/issues/4797)) ([3ce590f](https://github.com/corekraft/kore/commit/3ce590f22ea0dc035f42e03ca9aa2efa902bf1d7))
* **harness:** accept a retirement pull request as a contract step on a local outcome ([#4700](https://github.com/corekraft/kore/issues/4700)) ([220bd48](https://github.com/corekraft/kore/commit/220bd4891d6eb2b65b3db0be45d50fdf08ee8f11))
* **harness:** add the merge-run source to flag activate behind a flag ([#4767](https://github.com/corekraft/kore/issues/4767)) ([3add7c7](https://github.com/corekraft/kore/commit/3add7c78438ca3fbf5328545ba05e8a342c205e4))
* **harness:** carry the challenger verdict across a clean merge of main ([#4789](https://github.com/corekraft/kore/issues/4789)) ([be08c7d](https://github.com/corekraft/kore/commit/be08c7dcf1ff3fd44097eb3d92359c1ef7399c6e))
* **harness:** carry the evidence status from an earlier head in the queue read ([#4619](https://github.com/corekraft/kore/issues/4619)) ([6ddae1d](https://github.com/corekraft/kore/commit/6ddae1dbc83a0fd0a1888029d5c6b2b0b2c8fe9b))
* **harness:** carry the principles review verdict across a clean merge of main ([#4730](https://github.com/corekraft/kore/issues/4730)) ([5edec32](https://github.com/corekraft/kore/commit/5edec3200171ec35b26672fe09611a4ad78578dd))
* **harness:** count every writer model of a loop change in the challenge ([#4731](https://github.com/corekraft/kore/issues/4731)) ([267e932](https://github.com/corekraft/kore/commit/267e9321693d0184ea352a260ecd04e2a4e0edac))
* **harness:** name the idea record whose issue is the ticket ([#4758](https://github.com/corekraft/kore/issues/4758)) ([4a3dfb0](https://github.com/corekraft/kore/commit/4a3dfb01e992f1db0d05f80a5586a76ff6d4f217))
* **harness:** pr open warns on a loop change with a commit that names no model ([#4780](https://github.com/corekraft/kore/issues/4780)) ([abdf55e](https://github.com/corekraft/kore/commit/abdf55ebbd77d4ab1c4dbe1aa35c48fbb72f826f))
* **harness:** read an expand PR's merge, check run and added files ([#4785](https://github.com/corekraft/kore/issues/4785)) ([51dcd9e](https://github.com/corekraft/kore/commit/51dcd9ea6f67738f2ed07739b29396a32cc4aa65))
* **harness:** read the local verification outcomes on main for a flag ([#4792](https://github.com/corekraft/kore/issues/4792)) ([6bcfbe0](https://github.com/corekraft/kore/commit/6bcfbe0625a3024d21c3b496f4640af04b2a33e1))
* **harness:** rewrite an open pull request's summary through the tool ([#4694](https://github.com/corekraft/kore/issues/4694)) ([797c46c](https://github.com/corekraft/kore/commit/797c46cfab5ab80932b6bfd894bc56464ab8cfb6))
* **hook:** add the Co-Authored-By trailer from KORE_MODEL to a new commit ([#4757](https://github.com/corekraft/kore/issues/4757)) ([0c3438e](https://github.com/corekraft/kore/commit/0c3438e26b7b88bda4a49d39cdb43517860d3c5d))
* **platform:** add the flag platform-rollout-shadow, off in vps ([#4751](https://github.com/corekraft/kore/issues/4751)) ([5f1cbd7](https://github.com/corekraft/kore/commit/5f1cbd72f94b8a24f4a8e60bea7d227146b93dce))
* **platform:** read the logs of pods not ready in a failed release ([#4732](https://github.com/corekraft/kore/issues/4732)) ([f8cbbd1](https://github.com/corekraft/kore/commit/f8cbbd1906bab4c6012c5efe9a3833c0b4cc6f93))
* **platform:** route a platform app to the https-platform listener ([#4728](https://github.com/corekraft/kore/issues/4728)) ([e88f85d](https://github.com/corekraft/kore/commit/e88f85dea5e6eaed4c78842a718fd1c8eda182e0))
* **platform:** turn platform-dns on in vps ([#4718](https://github.com/corekraft/kore/issues/4718)) ([08ec124](https://github.com/corekraft/kore/commit/08ec12451a016ee00a571ab87946e6e95ae4e67e))
* **platform:** turn platform-portal on in vps ([#4724](https://github.com/corekraft/kore/issues/4724)) ([9137427](https://github.com/corekraft/kore/commit/91374270b42698b239cf8e5f3d81fbab2717729e))
* **platform:** turn portal-staged-install on in vps ([#4723](https://github.com/corekraft/kore/issues/4723)) ([d6632a8](https://github.com/corekraft/kore/commit/d6632a845c9468b26e4ff14d94c45936178e6e48))
* **platform:** turn postgresql-image-mirror on in vps ([#4722](https://github.com/corekraft/kore/issues/4722)) ([aa69e0a](https://github.com/corekraft/kore/commit/aa69e0a217d2624362daaf5e4ad62e90b1c17c12)), closes [#4719](https://github.com/corekraft/kore/issues/4719)


### Bug fixes

* **canary:** refuse canary-prober while platform-dns is off ([#3887](https://github.com/corekraft/kore/issues/3887)) ([96fb5e8](https://github.com/corekraft/kore/commit/96fb5e8288fb01785d090b2230d72e9eb2137ae9))
* **ci:** load the YAML collection lint's prettier from the harness package ([#4788](https://github.com/corekraft/kore/issues/4788)) ([ea0ac70](https://github.com/corekraft/kore/commit/ea0ac703003f3e09d0b114c7c518577693ad23e2))
* **delivery:** give the acme-dns01 values to kore-local-tls under Argo delivery ([#4796](https://github.com/corekraft/kore/issues/4796)) ([5624487](https://github.com/corekraft/kore/commit/5624487df280466af9c966774c6e8d6097ef3fdd))
* **harness:** judge infra test folders and the root .gitignore as tooling ([#4755](https://github.com/corekraft/kore/issues/4755)) ([c7309c8](https://github.com/corekraft/kore/commit/c7309c89657bf4ef9ac06468fdbc5cd445616d02))
* **harness:** let a spec file a little over its budget pass with a warning ([#4769](https://github.com/corekraft/kore/issues/4769)) ([01f5d68](https://github.com/corekraft/kore/commit/01f5d68758cf5466170fe1b978c9e96a8a173405))
* **runtime:** mask the alert settings in a failed command of kore ([#4783](https://github.com/corekraft/kore/issues/4783)) ([974e25c](https://github.com/corekraft/kore/commit/974e25c06ebec2f59194d04097740daf5442506d))


### Performance

* **harness:** build a guard-only bundle beside the full bundle ([#4782](https://github.com/corekraft/kore/issues/4782)) ([56ce424](https://github.com/corekraft/kore/commit/56ce42438844ac73733de56cdc599d479302520c))


### Refactoring

* **harness:** move the guard command into the guard module ([#4750](https://github.com/corekraft/kore/issues/4750)) ([a6cffd9](https://github.com/corekraft/kore/commit/a6cffd9e7632b6d46d5e0dd0caf554c155278dc4))


### Documentation

* **ideas:** record the judge-release-proof idea and its outcome ([#4801](https://github.com/corekraft/kore/issues/4801)) ([830a2f2](https://github.com/corekraft/kore/commit/830a2f2d4148fe955eadd8319a60ebde3855618b))
* **ideas:** record the vps outcomes for the portal image and staged install ([#4721](https://github.com/corekraft/kore/issues/4721)) ([0dd7d74](https://github.com/corekraft/kore/commit/0dd7d74627362ceb08b2e056f4c6c626fb537444))
* **ideas:** record the vps proofs of platform-dns and platform-portal ([#4716](https://github.com/corekraft/kore/issues/4716)) ([de70d11](https://github.com/corekraft/kore/commit/de70d11b6fe5905a2d856dd5aea28d344e9a7fa4))

## [0.66.0](https://github.com/corekraft/kore/compare/v0.65.0...v0.66.0) (2026-12-11)


### Features

* **postgresql:** pass the platform mirror to PostgreSQL through Argo CD behind postgresql-image-mirror ([#4711](https://github.com/corekraft/kore/issues/4711)) ([8ddc16e](https://github.com/corekraft/kore/commit/8ddc16e3efb0a446304e1a072849a95b86dfa9f3))
* **vps:** turn host-update-shadow on in vps after its confirmed proof ([#4715](https://github.com/corekraft/kore/issues/4715)) ([ad0007f](https://github.com/corekraft/kore/commit/ad0007f181ea58970f0a57cef4bc5aeadd9c0b30))


### Documentation

* **agents:** split the typecheck and test rule between the commit hook and CI check ([#4705](https://github.com/corekraft/kore/issues/4705)) ([4545d43](https://github.com/corekraft/kore/commit/4545d438c5253145985b10d48e7c39507ebd51d1))
* **ideas:** record the confirmed vps proof of host-update-shadow ([#4714](https://github.com/corekraft/kore/issues/4714)) ([a7aac27](https://github.com/corekraft/kore/commit/a7aac279adb36abde883000e46a941a653a93256))

## [0.65.0](https://github.com/corekraft/kore/compare/v0.64.0...v0.65.0) (2026-12-11)


### Features

* **canary:** make the probe write one tile to the probe cell ([#4399](https://github.com/corekraft/kore/issues/4399)) ([730d96f](https://github.com/corekraft/kore/commit/730d96f5763f6e0ba3c72b9d0b80bb268e333c43))
* **postgresql:** pass the platform mirror to the PostgreSQL chart behind postgresql-image-mirror ([#4708](https://github.com/corekraft/kore/issues/4708)) ([908f278](https://github.com/corekraft/kore/commit/908f2782481a15a223faddddb64d8bf4d23819b3))

## [0.64.0](https://github.com/corekraft/kore/compare/v0.63.0...v0.64.0) (2026-12-10)


### Features

* **agents:** gate the stage ledger copy timer behind a local flag ([#4663](https://github.com/corekraft/kore/issues/4663)) ([c2995e6](https://github.com/corekraft/kore/commit/c2995e67c8551bc9fdca4b96cbdfd2551edd66da))
* **backup:** add the canary check unit with its drill refusal error ([#4599](https://github.com/corekraft/kore/issues/4599)) ([e9c1cec](https://github.com/corekraft/kore/commit/e9c1cec24b0e557f51518adbde66fec13b3aa43d))
* **backup:** record the weekly canary restore drill verdict ([#4642](https://github.com/corekraft/kore/issues/4642)) ([6e4e3b9](https://github.com/corekraft/kore/commit/6e4e3b93e4c08d49412eca626a1a98072b16fb61))
* **certificates:** leave foreign names to the workload chart while service-listener-sets is on ([#4634](https://github.com/corekraft/kore/issues/4634)) ([b5415c1](https://github.com/corekraft/kore/commit/b5415c1fed9220c4588759574151145458dae2b8))
* **delivery:** seed a probe package that links to undercurrent ([#4664](https://github.com/corekraft/kore/issues/4664)) ([85944a9](https://github.com/corekraft/kore/commit/85944a9a4339937fdf9762e74e6472bf0593a806))
* **evals:** run the light-path bar with the eval-light task ([#4647](https://github.com/corekraft/kore/issues/4647)) ([37abb0d](https://github.com/corekraft/kore/commit/37abb0d138cec7a08fb19d517585a0fd617b37bd))
* **flow:** count the re-reviews that follow a merge of main alone at a split time ([#4612](https://github.com/corekraft/kore/issues/4612)) ([8bd1d31](https://github.com/corekraft/kore/commit/8bd1d312c5e9140c2045214080e55c019aa28b8c))
* **golden-path:** pass the dynamic DDL credential flag to the migration hook ([#4638](https://github.com/corekraft/kore/issues/4638)) ([b975ef2](https://github.com/corekraft/kore/commit/b975ef23e55ca7b43c6d16310c49f34632ebed36))
* **harness:** add harness ledger copy for the vps stage ledger copy ([#4611](https://github.com/corekraft/kore/issues/4611)) ([a1767ba](https://github.com/corekraft/kore/commit/a1767ba07c701d621c6763a3cdb53a3f682866b8))
* **harness:** add the local retirement rule as a pure judge module ([#4660](https://github.com/corekraft/kore/issues/4660)) ([1376d2a](https://github.com/corekraft/kore/commit/1376d2a1f1c401a4a7ddfa39c8d3e98bba1d19eb))
* **harness:** add the merge-stage split of the flow report, unread until its flag is wired ([#4564](https://github.com/corekraft/kore/issues/4564)) ([52f631b](https://github.com/corekraft/kore/commit/52f631bab253929192dc65edd1fab616b064ded7))
* **harness:** close the planned tickets after a judge merge, behind judge-close-tickets ([#4680](https://github.com/corekraft/kore/issues/4680)) ([e04653e](https://github.com/corekraft/kore/commit/e04653ec43a1213bb93f52cc1737e696d8d69dd7))
* **harness:** fail a loop change closed unless every writer model has a verdict ([#4685](https://github.com/corekraft/kore/issues/4685)) ([931dc72](https://github.com/corekraft/kore/commit/931dc725e633ca000898af189135a59004bb755a))
* **harness:** gate the overlay layer check behind judge-overlay-layers ([#4633](https://github.com/corekraft/kore/issues/4633)) ([ad20e18](https://github.com/corekraft/kore/commit/ad20e18dbaea194506d9a0f6de4dd8b4c528880c))
* **harness:** make the merge queue read the light review of a light pull request ([#4692](https://github.com/corekraft/kore/issues/4692)) ([9fcbda8](https://github.com/corekraft/kore/commit/9fcbda859c93cee7131141106def917ef36e105d))
* **harness:** mark a retired flag and refuse it in activate and progress ([#4615](https://github.com/corekraft/kore/issues/4615)) ([001c14d](https://github.com/corekraft/kore/commit/001c14de4782f4a537467833726df0506797251d))
* **harness:** plan the tickets a judge merge closes behind judge-close-tickets ([#4623](https://github.com/corekraft/kore/issues/4623)) ([415c3fb](https://github.com/corekraft/kore/commit/415c3fb8fac08cd2d0637652ceecdcca6aba1c7a))
* **harness:** read only declared layers and code reads for overlay edits ([#4675](https://github.com/corekraft/kore/issues/4675)) ([4fd919f](https://github.com/corekraft/kore/commit/4fd919f02abd1d61de7589d2342fa87de41c0b40))
* **harness:** read the carried verdict in judge approve and the queue ([#4626](https://github.com/corekraft/kore/issues/4626)) ([2bd593c](https://github.com/corekraft/kore/commit/2bd593cf8125546de3b4af32e9a306f27ad3d84c))
* **harness:** read the writers of a change from its commits ([#4670](https://github.com/corekraft/kore/issues/4670)) ([d48bae0](https://github.com/corekraft/kore/commit/d48bae0adc1aad3dbbdec585211a84c76a6fc0b3))
* **harness:** record review rule labels on review.run events ([#4631](https://github.com/corekraft/kore/issues/4631)) ([80377e3](https://github.com/corekraft/kore/commit/80377e33f80b5e83e77e6ec8acc646df43402482))
* **harness:** retire a harness flag under the local rule behind flag-retire-local ([#4669](https://github.com/corekraft/kore/issues/4669)) ([00968cc](https://github.com/corekraft/kore/commit/00968cc04b45a969b5860787f58fcfa9bef677d8))
* **harness:** split a pull request body into its summary and the parts that stay ([#4635](https://github.com/corekraft/kore/issues/4635)) ([2b46631](https://github.com/corekraft/kore/commit/2b46631400e729b8db5c6469c8f987d346c56865))
* **harness:** turn flag-retire-local on in local after its replay ([#4696](https://github.com/corekraft/kore/issues/4696)) ([25ddda4](https://github.com/corekraft/kore/commit/25ddda48a3bb2ced82657af4aa2eff94a319ec52))
* **harness:** turn light-path off through a pull request ([#4624](https://github.com/corekraft/kore/issues/4624)) ([e89c350](https://github.com/corekraft/kore/commit/e89c350e2825204746b10440c696e4cddb2f5e36))
* **harness:** wire the merge-stage split to the flow report behind merge-stage-split ([#4655](https://github.com/corekraft/kore/issues/4655)) ([f2087f8](https://github.com/corekraft/kore/commit/f2087f830319fba39f07082160419d07fb8b35da))
* **kotlin-bff:** run the session table migration in a migrate command ([#4572](https://github.com/corekraft/kore/issues/4572)) ([5b5e01b](https://github.com/corekraft/kore/commit/5b5e01ba0adb34d82c4604a03398101272dad666))
* **platform:** admit HTTP-01 solver routes from shared-gateway namespaces on port 80 ([#4659](https://github.com/corekraft/kore/issues/4659)) ([be3ee5d](https://github.com/corekraft/kore/commit/be3ee5d6e5c97319067e32e1be52f72ddabbad47))
* **platform:** turn platform-argocd-delivery on in vps ([#4661](https://github.com/corekraft/kore/issues/4661)) ([e3efe03](https://github.com/corekraft/kore/commit/e3efe03f18a3160a98c191a6bee7b63a2adb35ff))
* **platform:** turn platform-shared-gateway on in vps ([#4646](https://github.com/corekraft/kore/issues/4646)) ([2bbb5ae](https://github.com/corekraft/kore/commit/2bbb5ae6eac8ab409fd52de8d970da26232c9741))
* **postgresql:** take the platform mirror repository in the chart ([#4699](https://github.com/corekraft/kore/issues/4699)) ([496a348](https://github.com/corekraft/kore/commit/496a34873bda8310a9c79c4200128dd518332b3e))
* **vps:** add the host-update-shadow flag and its flag-off removal ([#4667](https://github.com/corekraft/kore/issues/4667)) ([7336100](https://github.com/corekraft/kore/commit/7336100b8dbcb525e903a7304aa09bfca651d4e8))
* **vps:** install the harness on the judge host from a commit of main ([#4568](https://github.com/corekraft/kore/issues/4568)) ([e69951f](https://github.com/corekraft/kore/commit/e69951fe5cbd139b7f01e27a32d946450e491c73))
* **vps:** install the shadow run of the host updater behind host-update-shadow ([#4693](https://github.com/corekraft/kore/issues/4693)) ([604e855](https://github.com/corekraft/kore/commit/604e8555fd4f9e42eaf01ec982385aa6d6191d2c))


### Bug fixes

* **harness:** fetch the pull request before the verdict carry reads git ([#4681](https://github.com/corekraft/kore/issues/4681)) ([8ef4716](https://github.com/corekraft/kore/commit/8ef47160136e2c19faa7f5d1917f8969cc75a8ff))
* **harness:** read every merge of the sample window past the listing limit ([#4690](https://github.com/corekraft/kore/issues/4690)) ([8f68ad9](https://github.com/corekraft/kore/commit/8f68ad974114a7346772ad58f12f74244b0da782))
* **harness:** read merged pull requests in date windows past the listing limit ([#4653](https://github.com/corekraft/kore/issues/4653)) ([b13a224](https://github.com/corekraft/kore/commit/b13a22435a310d6177991d896650b0a235b75952))
* **harness:** retire a flag by editing only its catalog entry ([#4698](https://github.com/corekraft/kore/issues/4698)) ([36cbace](https://github.com/corekraft/kore/commit/36cbace10f2c34d9d0f41049e36b9739704bdb8d))
* **hooks:** expect node and npm at the end of the check job's install args ([#4639](https://github.com/corekraft/kore/issues/4639)) ([c5c1682](https://github.com/corekraft/kore/commit/c5c1682934cc53cda2326da592de28bd82e9c0fe))


### Performance

* **harness:** queue merge lists the full runs once per read pass ([#4621](https://github.com/corekraft/kore/issues/4621)) ([23172f7](https://github.com/corekraft/kore/commit/23172f7eb7168c8fb2729853853d8ab4c8e5aaef))
* **harness:** start the guard's terminal lookup while git resolves the launch root ([#4671](https://github.com/corekraft/kore/issues/4671)) ([6eb34fb](https://github.com/corekraft/kore/commit/6eb34fb92c25acf261f4f9dab75ad3f13f4867de))


### Refactoring

* **harness:** delete the unused children pause and remove a type cast in a queue spec ([#4658](https://github.com/corekraft/kore/issues/4658)) ([280b264](https://github.com/corekraft/kore/commit/280b2642337a232a28a265c390bdd05b1b346c63))
* **harness:** delete the unused pr watcher functions from the wait command ([#4630](https://github.com/corekraft/kore/issues/4630)) ([d3fd702](https://github.com/corekraft/kore/commit/d3fd7025699f6cff22a8225cc6003b60599fddf6))
* **harness:** move the precheck's light review behind withLightReview ([#4632](https://github.com/corekraft/kore/issues/4632)) ([e1bce7b](https://github.com/corekraft/kore/commit/e1bce7bf251bfcd93b06cad181b63976b5d17ba6))
* **harness:** move the principles review check into checks-review ([#4640](https://github.com/corekraft/kore/issues/4640)) ([d6736e6](https://github.com/corekraft/kore/commit/d6736e6686eee62cc03de1b030eb55e773cc1085))
* **harness:** read a flag entry's members from one module ([#4691](https://github.com/corekraft/kore/issues/4691)) ([5528010](https://github.com/corekraft/kore/commit/55280104335ef9d4370af420fcc3d5a52ff00c4c))


### Documentation

* **ideas:** name the probe image and give idea 0203 its own issue ([#4674](https://github.com/corekraft/kore/issues/4674)) ([9457f9f](https://github.com/corekraft/kore/commit/9457f9f46e2dbab87b17d969b10b214a4d5b9429))
* **ideas:** record the confirmed outcome of idea 0210 ([#4637](https://github.com/corekraft/kore/issues/4637)) ([28960e8](https://github.com/corekraft/kore/commit/28960e820b642d2312613fb877ccd8256bafbcb3))
* **ideas:** record the shared gateway and argocd delivery live run in vps ([#4616](https://github.com/corekraft/kore/issues/4616)) ([26f2053](https://github.com/corekraft/kore/commit/26f2053dd54c9d72bb0421f1d432419cf6d4f084))

## [0.63.0](https://github.com/corekraft/kore/compare/v0.62.0...v0.63.0) (2026-12-10)


### Features

* **app-flags:** read an app flag's state and release digest per environment ([#4518](https://github.com/corekraft/kore/issues/4518)) ([98b2d21](https://github.com/corekraft/kore/commit/98b2d21bc1bb9b5e303d766c93d87eab4090c582))
* **database-change:** mount the projected token for the migration login behind dynamic-ddl-credential ([#4608](https://github.com/corekraft/kore/issues/4608)) ([4d3bc39](https://github.com/corekraft/kore/commit/4d3bc39bac3bf7d86d8ddf594855f1a12784dec7))
* **delivery:** add a seed command that lands the seed workflow on main ([#4517](https://github.com/corekraft/kore/issues/4517)) ([941e399](https://github.com/corekraft/kore/commit/941e3997fa6060f852f7b5c8cd13b1d50465faea))
* **evals:** run the light-path cases with one command ([#4532](https://github.com/corekraft/kore/issues/4532)) ([d400619](https://github.com/corekraft/kore/commit/d4006193e2cc88082e643295456f4c9d904ee077))
* **flags:** turn on flag-proof-kube-context in local ([#4565](https://github.com/corekraft/kore/issues/4565)) ([963f778](https://github.com/corekraft/kore/commit/963f778aa635ac995e2c393ee3fbfda630495447))
* **flags:** turn review-at-open on in local ([#4566](https://github.com/corekraft/kore/issues/4566)) ([4f5e891](https://github.com/corekraft/kore/commit/4f5e89172b9dd9eb75b4f360d77f343f1da72941))
* **flags:** turn workflow-permissions-unreadable-on on in local ([#4557](https://github.com/corekraft/kore/issues/4557)) ([4636903](https://github.com/corekraft/kore/commit/463690361510c0d6d6f5c355121f8c2e344d8084))
* **harness:** add poll-read-cache behind github-read-cache, one request each 10 seconds ([#4583](https://github.com/corekraft/kore/issues/4583)) ([114f785](https://github.com/corekraft/kore/commit/114f785bc4a4de5004dba1d0629740f3842b1343))
* **harness:** add the github read cache poller module ([#4554](https://github.com/corekraft/kore/issues/4554)) ([1aafda2](https://github.com/corekraft/kore/commit/1aafda221f6f2fb88c08fc76495112055a9160ce))
* **harness:** add the overlay edit reader, with no caller yet ([#4531](https://github.com/corekraft/kore/issues/4531)) ([8922d72](https://github.com/corekraft/kore/commit/8922d721c99b2884f3ba823601c5fef56035c568))
* **harness:** add the review sample command ([#4489](https://github.com/corekraft/kore/issues/4489)) ([bed99a9](https://github.com/corekraft/kore/commit/bed99a95a11abb4e5bdf83ab01f2a620a13f2747))
* **harness:** ask for the author marker and a challenge with light-path alone ([#4523](https://github.com/corekraft/kore/issues/4523)) ([b8e7751](https://github.com/corekraft/kore/commit/b8e77513c200939097ddc33d6b5f37755e3ed1e3))
* **harness:** carry a judge verdict across a clean merge of main, behind the verdict-carry flag ([#4429](https://github.com/corekraft/kore/issues/4429)) ([aa8d68f](https://github.com/corekraft/kore/commit/aa8d68f2ac3cf3d60dd9b4b5b4d614ae75526e2f))
* **harness:** carry the evidence status across a clean merge of main ([#4575](https://github.com/corekraft/kore/issues/4575)) ([f19c128](https://github.com/corekraft/kore/commit/f19c128b8f2115d068593cd040e0aff8c4e41305))
* **harness:** file the sampled break as an issue ([#4601](https://github.com/corekraft/kore/issues/4601)) ([0fcef3a](https://github.com/corekraft/kore/commit/0fcef3ab4ae98f727bf40d2552e84ac9a5ec49b8))
* **harness:** make the queue wait for required checks behind verdict-carry ([#4427](https://github.com/corekraft/kore/issues/4427)) ([1cbdee6](https://github.com/corekraft/kore/commit/1cbdee6d475cfad64f8276eeb0ef3e77cdd003ad))
* **harness:** pass the stage ledger copy its overlay and add the kore bridge ([#4558](https://github.com/corekraft/kore/issues/4558)) ([40b961c](https://github.com/corekraft/kore/commit/40b961c26cec4a7bb164c69760d592b466f25ee7))
* **harness:** pr open and review run accept the activation pattern behind judge-activation ([#4597](https://github.com/corekraft/kore/issues/4597)) ([aad7032](https://github.com/corekraft/kore/commit/aad70323bb21283e9c7218b10266935afe6ca08a))
* **harness:** pr open prints the next pr evidence command for the profile ([#4574](https://github.com/corekraft/kore/issues/4574)) ([c63b1cb](https://github.com/corekraft/kore/commit/c63b1cbaa7b9b84b7dc9766d35d90ee7f585d0a9))
* **harness:** print sessions and agent-minutes per merged change behind light-path ([#4530](https://github.com/corekraft/kore/issues/4530)) ([fbe14a4](https://github.com/corekraft/kore/commit/fbe14a46512f997ba7502319cc44b451f207754e))
* **harness:** report the declared canary exclusions that the count used ([#4581](https://github.com/corekraft/kore/issues/4581)) ([7759124](https://github.com/corekraft/kore/commit/77591247f0aae01bfd6a8eb29a2cbb3d61b1f952))
* **harness:** run the live run check of a No flag pull request in the judge ([#4540](https://github.com/corekraft/kore/issues/4540)) ([cfbf705](https://github.com/corekraft/kore/commit/cfbf70519ca447f18249a7306022fd3e29e12c75))
* **harness:** skip the review and use a Sonnet judge for a light pull request in the one-idea run ([#4521](https://github.com/corekraft/kore/issues/4521)) ([f0d2a4e](https://github.com/corekraft/kore/commit/f0d2a4e9d86f9b0a3212761e86b0ebb4916e4ce9))
* **harness:** warn on an undeclared flag name in a pr open body ([#4534](https://github.com/corekraft/kore/issues/4534)) ([141e2d8](https://github.com/corekraft/kore/commit/141e2d8c6b31c7880ecf3a0324a6a7b9ead8c156))
* **host-update:** add the shadow command and its entry ([#4548](https://github.com/corekraft/kore/issues/4548)) ([f131dda](https://github.com/corekraft/kore/commit/f131dda4fbee846a5ed7925d341f123ad471cc76))
* **host-update:** build the shadow run into a bundle node can start ([#4571](https://github.com/corekraft/kore/issues/4571)) ([9d8175a](https://github.com/corekraft/kore/commit/9d8175ae27c945151936fc00a4b6887082d576eb)), closes [#4213](https://github.com/corekraft/kore/issues/4213)
* **judge:** check whether a pair of heads is a clean merge of main alone ([#4573](https://github.com/corekraft/kore/issues/4573)) ([b434f91](https://github.com/corekraft/kore/commit/b434f918d6ab5bd094d310da36bd5c29e99085ab))
* **platform:** accept a retired harness flag in the local overlay ([#4591](https://github.com/corekraft/kore/issues/4591)) ([f819597](https://github.com/corekraft/kore/commit/f8195976fb9778053a20f890fe97a6a94d545916))
* **platform:** add the platform-recovery-hold flag and refuse --recover ([#4567](https://github.com/corekraft/kore/issues/4567)) ([6cc4b78](https://github.com/corekraft/kore/commit/6cc4b78498f1040b3e2763cf00538a2323eae75e))
* **platform:** converge the judge VM's user, tools and age key from the host playbook ([#4529](https://github.com/corekraft/kore/issues/4529)) ([ae23665](https://github.com/corekraft/kore/commit/ae236652c6dac59bdadf486f3b742bd6c049409e))
* **platform:** turn k3s-registry-trust on in vps ([#4562](https://github.com/corekraft/kore/issues/4562)) ([4059381](https://github.com/corekraft/kore/commit/4059381674dcc90fcf89c340af208adfa034ee8e))
* **platform:** turn platform-organization-service-apis on in vps ([#4579](https://github.com/corekraft/kore/issues/4579)) ([49b02b3](https://github.com/corekraft/kore/commit/49b02b3574b50c48360845fc915ec3f4febad1c7))
* **tools:** run only the changed specs locally behind the related-tests-in-ci flag ([#4577](https://github.com/corekraft/kore/issues/4577)) ([c7d7878](https://github.com/corekraft/kore/commit/c7d7878525e9af65ae4fe884e10faffeba0a65e2))
* **tools:** skip the related unit tests in the commit hook behind the related-tests-in-ci flag ([#4600](https://github.com/corekraft/kore/issues/4600)) ([79f8d12](https://github.com/corekraft/kore/commit/79f8d12b1af26320a12c68fcf8d79190e7f6f1ed))
* **writer:** skip the branch review for a light change ([#4522](https://github.com/corekraft/kore/issues/4522)) ([15996db](https://github.com/corekraft/kore/commit/15996dbbc2312742489bf4d998f6f2b160684686))


### Bug fixes

* **delivery:** the platform app images workflow pushes nothing when a public caller's package is missing or public ([#4516](https://github.com/corekraft/kore/issues/4516)) ([f4ffe4b](https://github.com/corekraft/kore/commit/f4ffe4b25692b31642265fa717ecf5e19231920c))
* **harness:** a pull request wait under hc starts no gh watch child ([#4592](https://github.com/corekraft/kore/issues/4592)) ([7350291](https://github.com/corekraft/kore/commit/735029150f2ed13626b937b3a902ad90efab036e))
* **harness:** skip the harness install and build at a merge base with no harness lock file ([#4542](https://github.com/corekraft/kore/issues/4542)) ([ccdda77](https://github.com/corekraft/kore/commit/ccdda77b4c993c2b154b8176363eb89ba8470d19))
* **harness:** spawn a worktree without the checkout hook when the store is on ([#4588](https://github.com/corekraft/kore/issues/4588)) ([9be9b3a](https://github.com/corekraft/kore/commit/9be9b3a02d071a60fa1925ce1d012cb9e8371b28))
* **harness:** the pattern check reads a harness flag constant ([#4553](https://github.com/corekraft/kore/issues/4553)) ([2a2b622](https://github.com/corekraft/kore/commit/2a2b622be3bf99bcfe207ef4085082f935137f77))
* **suborgs:** mark two suborg capabilities live and expect the vps flags the tenancy spec needs ([#4595](https://github.com/corekraft/kore/issues/4595)) ([d404c36](https://github.com/corekraft/kore/commit/d404c364ad29a652d6c095f2b4ecfce87b20827a))


### Performance

* **harness:** judge coverage takes full runs a caller already listed ([#4596](https://github.com/corekraft/kore/issues/4596)) ([a357246](https://github.com/corekraft/kore/commit/a3572460ab4bd4e69ef554fe927e80f0a153201e))


### Refactoring

* **harness:** add the batched capability item reader ([#4594](https://github.com/corekraft/kore/issues/4594)) ([d59824b](https://github.com/corekraft/kore/commit/d59824be89e87d3a0b887b866909886162a3b19a))
* **harness:** move the batched issue reader into its own module ([#4605](https://github.com/corekraft/kore/issues/4605)) ([dca43c6](https://github.com/corekraft/kore/commit/dca43c6741f83f2b8d0f95152d7c4c890d0dd67e))
* **harness:** move the gather step of the judge precheck into its own module ([#4537](https://github.com/corekraft/kore/issues/4537)) ([a92e51e](https://github.com/corekraft/kore/commit/a92e51e38aa06c809778bcb5ad230728fde05db7))
* **harness:** move the queue's judge reads to their own module ([#4609](https://github.com/corekraft/kore/issues/4609)) ([d1a6092](https://github.com/corekraft/kore/commit/d1a60928abb367dff86134b3028429ce09a8e502))
* **harness:** read capability items through the batched reader ([#4610](https://github.com/corekraft/kore/issues/4610)) ([b005130](https://github.com/corekraft/kore/commit/b0051309a8c71dae94c49819dd3ba124151e74f2))


### Documentation

* **evidence-activation:** record the local retirement rule behind flag-retire-local ([#4551](https://github.com/corekraft/kore/issues/4551)) ([8c1ed0e](https://github.com/corekraft/kore/commit/8c1ed0e0cfa5cdc72bac07c634d8d4f6b0fe18e1))
* **ideas:** file the vps proof ideas for platform-dns and platform-dns-host-address ([#4552](https://github.com/corekraft/kore/issues/4552)) ([1d5c2bc](https://github.com/corekraft/kore/commit/1d5c2bc763f07827057d77e3032f981a8cc470c6))
* **ideas:** name the Argo CD origin conditions on the vps proofs and file the shared gateway vps proof ([#4593](https://github.com/corekraft/kore/issues/4593)) ([08be48b](https://github.com/corekraft/kore/commit/08be48b355fba8caa6104bcc63b20d24e428ce85))
* **judge:** say a new refusal on developer tooling is no behaviour change ([#4559](https://github.com/corekraft/kore/issues/4559)) ([2716459](https://github.com/corekraft/kore/commit/271645962df315538eca5032e45979995296c837))

## [0.62.0](https://github.com/corekraft/kore/compare/v0.61.0...v0.62.0) (2026-12-10)


### Features

* **app-flags:** record an app flag window once and reuse it on a rerun ([#4460](https://github.com/corekraft/kore/issues/4460)) ([b2b2ff9](https://github.com/corekraft/kore/commit/b2b2ff91dd07d42a0e768d3e38484162dd63d103))
* **backup:** add kore backup ledger-copy for the daily stage-ledger copy ([#4480](https://github.com/corekraft/kore/issues/4480)) ([4c69f53](https://github.com/corekraft/kore/commit/4c69f534ebf0ccd7a483c1a7d64de704b18d442f))
* **ci:** split the integration jobs by path and run them on main ([#4443](https://github.com/corekraft/kore/issues/4443)) ([673fece](https://github.com/corekraft/kore/commit/673feceff07d7ad7ec61360930e05f2123b58535))
* **delivery:** pass the own zone and the external issuer to the workload chart ([#4476](https://github.com/corekraft/kore/issues/4476)) ([3e65b17](https://github.com/corekraft/kore/commit/3e65b17a5c5f496713a2082602418116fc6f84b5))
* **flags:** turn proof-run-gate on in local ([#4400](https://github.com/corekraft/kore/issues/4400)) ([41e99ce](https://github.com/corekraft/kore/commit/41e99cef9a6124298bf08dd2224d5731d7bf946f))
* **flow:** compute sessions and agent-minutes per merged change across a split ([#4421](https://github.com/corekraft/kore/issues/4421)) ([ad9b0f0](https://github.com/corekraft/kore/commit/ad9b0f079ad6b8e6eda633b4cc8dcc921c2bcdfd))
* **golden-path:** let a service declare its frontend hosted outside the cluster ([#4515](https://github.com/corekraft/kore/issues/4515)) ([176854d](https://github.com/corekraft/kore/commit/176854d9c504c81765c7409d5275192490195d75))
* **harness:** add the flow github-calls command and its help ([#4512](https://github.com/corekraft/kore/issues/4512)) ([3899ee3](https://github.com/corekraft/kore/commit/3899ee3a65a5e2e0a40429d8f95b8a65ece85531))
* **harness:** add the pure function that counts a window's gh calls ([#4498](https://github.com/corekraft/kore/issues/4498)) ([bcdecdc](https://github.com/corekraft/kore/commit/bcdecdc656b33b2c652deff3fe880b18aacedd12))
* **harness:** ask for a challenger on light-path activations and judge changes ([#4464](https://github.com/corekraft/kore/issues/4464)) ([2aa0e38](https://github.com/corekraft/kore/commit/2aa0e385db439dc7d5d426d4d5f144f04f91c656))
* **harness:** build the light sample's ports over the repository ([#4468](https://github.com/corekraft/kore/issues/4468)) ([80be98f](https://github.com/corekraft/kore/commit/80be98fce86f5dd9b89c7379d056f626c049f9b2))
* **harness:** judge one shadow run of the host updater ([#4514](https://github.com/corekraft/kore/issues/4514)) ([0a61e92](https://github.com/corekraft/kore/commit/0a61e92f8e74d38380a4f12e81803f52f2e8611e))
* **harness:** judge the host range of a shadow run ([#4506](https://github.com/corekraft/kore/issues/4506)) ([0c1785e](https://github.com/corekraft/kore/commit/0c1785e996183837671d2d51048b10834c611d3f))
* **harness:** label the upstream gate's would-pass false positives and sample ten ([#4436](https://github.com/corekraft/kore/issues/4436)) ([5087e33](https://github.com/corekraft/kore/commit/5087e332fd3e27e9b26b8d6fe35f7e2d6af409e3))
* **harness:** load the declared canary exclusions from a checked file ([#4495](https://github.com/corekraft/kore/issues/4495)) ([a3ba7d6](https://github.com/corekraft/kore/commit/a3ba7d64e8fdcae1ea7997b48d9cd6316c6861cb))
* **harness:** read the facts of the kore-vps rollout rule ([#4450](https://github.com/corekraft/kore/issues/4450)) ([45f7b9a](https://github.com/corekraft/kore/commit/45f7b9aea290d8c79281e7d0056a060ab93b42e6))
* **harness:** read the links and flag names in a pr open body ([#4490](https://github.com/corekraft/kore/issues/4490)) ([731ee1a](https://github.com/corekraft/kore/commit/731ee1af2dfee462af3b7cbe313b6e7216211e85))
* **harness:** read the values layers an overlay edit adds, with the flag each one names ([#4509](https://github.com/corekraft/kore/issues/4509)) ([b06a40e](https://github.com/corekraft/kore/commit/b06a40e58f9a3e9e9614ba2d3fab3387f2c5e113))
* **harness:** record each gh call a Bash tool makes ([#4455](https://github.com/corekraft/kore/issues/4455)) ([315c186](https://github.com/corekraft/kore/commit/315c1863d2adf0a2c495245053eaaac4a810a4e6))
* **harness:** refuse a light approval from a judge that is not on Sonnet ([#4470](https://github.com/corekraft/kore/issues/4470)) ([e6fdd42](https://github.com/corekraft/kore/commit/e6fdd428c52f15c854beea687d795da366efc764))
* **harness:** refuse a No flag line outside the two first-install patterns ([#4453](https://github.com/corekraft/kore/issues/4453)) ([487e38e](https://github.com/corekraft/kore/commit/487e38e4dbdf21eb1d783e60425377916eec2e44))
* **harness:** refuse a pr open body that names a file HEAD does not have ([#4511](https://github.com/corekraft/kore/issues/4511)) ([ed30941](https://github.com/corekraft/kore/commit/ed3094115b37b37c12acca174d9e0164a1ff1ac0))
* **harness:** refuse a pr open pattern that differs from the ticket's ([#4467](https://github.com/corekraft/kore/issues/4467)) ([3006b70](https://github.com/corekraft/kore/commit/3006b7052e524160479ad06b3e6d5e0d0f9824ca))
* **harness:** report the component reach gates in the feature-flagged hint ([#4437](https://github.com/corekraft/kore/issues/4437)) ([37a0559](https://github.com/corekraft/kore/commit/37a0559f4d850814a3f2092f31fc9f227451a204))
* **harness:** report the light field in the judge precheck ([#4428](https://github.com/corekraft/kore/issues/4428)) ([389553f](https://github.com/corekraft/kore/commit/389553f6a51b282ecc5d848b0a179644f5f6b082))
* **harness:** report which commits the kore-vps rollout holds ([#4477](https://github.com/corekraft/kore/issues/4477)) ([3ee8986](https://github.com/corekraft/kore/commit/3ee8986ae9723565723db9862b0d1e8684da5874))
* **harness:** run pr open's evidence in the workflow when evidence-on-actions is on ([#4451](https://github.com/corekraft/kore/issues/4451)) ([1b56ed1](https://github.com/corekraft/kore/commit/1b56ed188428d7902b34690bb9ccfa55c6a110fe))
* **harness:** skip the branch review for a light change while light-path is on ([#4420](https://github.com/corekraft/kore/issues/4420)) ([61208b3](https://github.com/corekraft/kore/commit/61208b366d9b146e6a36b0bb6f2e493d5be71629))
* **harness:** turn a range verdict into the fields of a shadow line ([#4492](https://github.com/corekraft/kore/issues/4492)) ([6276ad9](https://github.com/corekraft/kore/commit/6276ad9788a6ff51a2fadf39db515f6336e940c1))
* **harness:** write a pattern override line into the pr open body ([#4456](https://github.com/corekraft/kore/issues/4456)) ([f65b691](https://github.com/corekraft/kore/commit/f65b6912bc4fcbb20d25c057bf1cc9bb9a7fc13f))
* **hosts:** add the judge-host flag and the judge bridge firewall rule ([#4445](https://github.com/corekraft/kore/issues/4445)) ([abe397c](https://github.com/corekraft/kore/commit/abe397c1192c460e81306b2dc9d663c2cb15fd23))
* **images:** add kore images copy-app for locked app images ([#4435](https://github.com/corekraft/kore/issues/4435)) ([8e1bef0](https://github.com/corekraft/kore/commit/8e1bef085fbc603965f41ded9c46ef6938200d79))
* **judge:** give the role definitions their light steps ([#4472](https://github.com/corekraft/kore/issues/4472)) ([d4a55fb](https://github.com/corekraft/kore/commit/d4a55fb9793d051d49a1cb8f66f4c1ada2ed8dac))
* **judge:** run the light sample over picked merges through injected ports ([#4404](https://github.com/corekraft/kore/issues/4404)) ([b7ca6fa](https://github.com/corekraft/kore/commit/b7ca6fafebe54883d41007c59c2b22622ff87366))
* **platform:** add the judge VM role to the vps host playbook ([#4491](https://github.com/corekraft/kore/issues/4491)) ([dd13ee4](https://github.com/corekraft/kore/commit/dd13ee414f3b33acd7625a98fa6b31a3677005e7))
* **platform:** decide the recovery hold for kore platform up --recover ([#4507](https://github.com/corekraft/kore/issues/4507)) ([97310ba](https://github.com/corekraft/kore/commit/97310ba227b878550c6bf2941e4cbdc032dced42))
* **platform:** decide when the recovery hold lifts ([#4481](https://github.com/corekraft/kore/issues/4481)) ([5c407ec](https://github.com/corekraft/kore/commit/5c407ece60c23ce2264fae82ed05e952fa5bf777))
* **platform:** give each own-zone public name a DNS-01 certificate ([#4449](https://github.com/corekraft/kore/issues/4449)) ([891b07d](https://github.com/corekraft/kore/commit/891b07d56848bb020d221ea83fcc4899e341e587))
* **platform:** let vps deliver the Undercurrent Service record, with undercurrent-delivery off ([#4463](https://github.com/corekraft/kore/issues/4463)) ([1748f86](https://github.com/corekraft/kore/commit/1748f8637c90c78045995c950d535446a3c61691))
* **platform:** make the namespace platform and its listener set for the tenant root ([#4461](https://github.com/corekraft/kore/issues/4461)) ([bef29e4](https://github.com/corekraft/kore/commit/bef29e4822e120e52243b4a7bfcd52a29471b374))
* **platform:** pass each service's claimed foreign names to the delivery ([#4510](https://github.com/corekraft/kore/issues/4510)) ([7ce21bf](https://github.com/corekraft/kore/commit/7ce21bfd972ee9da6cdb0450bf3e01b2bb9c9e6d))
* **platform:** render the suborg NetworkPolicies in the platform namespace ([#4478](https://github.com/corekraft/kore/issues/4478)) ([b20f94f](https://github.com/corekraft/kore/commit/b20f94f257cf7671b61beeaa7ef5ed6bd7e13f5d))
* **platform:** render the tenant root AppProject behind both suborg flags ([#4452](https://github.com/corekraft/kore/issues/4452)) ([47da4fc](https://github.com/corekraft/kore/commit/47da4fc8cd2d6f419afe038ac61914047166cbae))
* **platform:** turn host-published-ports on in vps ([#4466](https://github.com/corekraft/kore/issues/4466)) ([a99f4ac](https://github.com/corekraft/kore/commit/a99f4ac76f0b844bd121ae006e7ebc5e7e6c2461))


### Bug fixes

* **harness:** build the harness bundle in the merge-base checkout before the proof tests ([#4524](https://github.com/corekraft/kore/issues/4524)) ([1b5cc2b](https://github.com/corekraft/kore/commit/1b5cc2bab24ecd2f61ca108c2fd8af020a799fba))
* **harness:** refuse an idea write into another checkout from a worktree ([#4508](https://github.com/corekraft/kore/issues/4508)) ([9dac5b0](https://github.com/corekraft/kore/commit/9dac5b057557280cb46b8197b39aca59ec80a77c))
* **harness:** say when the Safety pattern line is present but not last ([#4494](https://github.com/corekraft/kore/issues/4494)) ([7475f36](https://github.com/corekraft/kore/commit/7475f36691030d1ca2ee7aa4d1ed8ce91a9e0331))
* **platform:** limit the vps preflight check to kore-vps with a sixty minute timeout ([#4513](https://github.com/corekraft/kore/issues/4513)) ([#4519](https://github.com/corekraft/kore/issues/4519)) ([b862d07](https://github.com/corekraft/kore/commit/b862d07ab7b3489c580059e5321bc305bd808c72))


### Refactoring

* **harness:** compare overlays outside componentValues ([#4482](https://github.com/corekraft/kore/issues/4482)) ([6ade8e8](https://github.com/corekraft/kore/commit/6ade8e8e8e6c82201cba8016b409f372253022c5))
* **harness:** move the pr open declaration render into its own module ([#4439](https://github.com/corekraft/kore/issues/4439)) ([60dc96c](https://github.com/corekraft/kore/commit/60dc96c7ecd55d33f0e0e2757677bc068cef758f))


### Documentation

* **agents:** state the path-filtered integration jobs ([#4486](https://github.com/corekraft/kore/issues/4486)) ([bbda7ce](https://github.com/corekraft/kore/commit/bbda7ce32213f9446c86dc4b53c4aae50a9623ef))
* **ideas:** record the host-published-ports live run in vps ([#4457](https://github.com/corekraft/kore/issues/4457)) ([595345b](https://github.com/corekraft/kore/commit/595345b35fc7d0fb7050fcdef3814c54bea910cb)), closes [#1404](https://github.com/corekraft/kore/issues/1404)

## [0.61.0](https://github.com/corekraft/kore/compare/v0.60.0...v0.61.0) (2026-12-10)


### Features

* **delivery:** pass the release repository of each app while app-delivery is on ([#4322](https://github.com/corekraft/kore/issues/4322)) ([b663200](https://github.com/corekraft/kore/commit/b6632008c6bdabe16c96660a8b24ec2ae712ef30))
* **flags:** add the light-path flag, its decision record and its idea ([#4292](https://github.com/corekraft/kore/issues/4292)) ([c85e674](https://github.com/corekraft/kore/commit/c85e674e1e1d9ef038524242813fcf11f0fafe72))
* **harness:** add the canary report command ([#4359](https://github.com/corekraft/kore/issues/4359)) ([8b74565](https://github.com/corekraft/kore/commit/8b74565c11ad3841c676b30b7a37d5704279c5d9))
* **harness:** add the component reach check as a module ([#4425](https://github.com/corekraft/kore/issues/4425)) ([d35899d](https://github.com/corekraft/kore/commit/d35899d4b5a394b95263918ac2463e5b23908005))
* **harness:** add the judge's pattern-match check as a public module ([#4380](https://github.com/corekraft/kore/issues/4380)) ([e31c363](https://github.com/corekraft/kore/commit/e31c36326bc8ed1849785dc7ca5de055cf7af5fc))
* **harness:** add the pure rollout rule for the vps host update ([#4398](https://github.com/corekraft/kore/issues/4398)) ([2ea65ea](https://github.com/corekraft/kore/commit/2ea65ea5bd3e46c736567b2960cf2a08fd28a619))
* **harness:** add the verdict-carry flag, off in local, with its decision and idea ([#4314](https://github.com/corekraft/kore/issues/4314)) ([ba19b80](https://github.com/corekraft/kore/commit/ba19b80321eaa773bcdc5315229c1830e1bf62b6))
* **harness:** carry the upstream gate's false positives and sample into the scan's audit row ([#4368](https://github.com/corekraft/kore/issues/4368)) ([b84a827](https://github.com/corekraft/kore/commit/b84a827c23093c878fd02e15ad3907d18f6e359e))
* **harness:** check the live run comment of a no-flag pull request ([#4406](https://github.com/corekraft/kore/issues/4406)) ([9410238](https://github.com/corekraft/kore/commit/94102386dc158c2a41cd4fe08cef0f1bc42fbc66))
* **harness:** make the ticket reviewer check the safety pattern line ([#4371](https://github.com/corekraft/kore/issues/4371)) ([b87f13f](https://github.com/corekraft/kore/commit/b87f13f6ae3bf252ccc54f8d703d5b85a7d05604))
* **harness:** name the upstream gate and its flags on its audit, and count it in the audit window ([#4426](https://github.com/corekraft/kore/issues/4426)) ([274b944](https://github.com/corekraft/kore/commit/274b9449cf8bda016eead2ab12b1e49ade35e69b))
* **harness:** parse the light path's flag edits and fields ([#4407](https://github.com/corekraft/kore/issues/4407)) ([52cfdef](https://github.com/corekraft/kore/commit/52cfdefa88ff61785577c44e9dfe9c36fd897f75))
* **harness:** read the No flag and Live run lines of a pull request ([#4405](https://github.com/corekraft/kore/issues/4405)) ([5a727dd](https://github.com/corekraft/kore/commit/5a727dd252c3ab9efea69d180638c69bdb833e54))
* **harness:** record each host updater shadow line and read the applied commit ([#4396](https://github.com/corekraft/kore/issues/4396)) ([ae7151a](https://github.com/corekraft/kore/commit/ae7151aa100c9147a9eaaa8ea1c88cb70519bd64))
* **harness:** record enforced upstream passes and leave its audits out of friction ([#4351](https://github.com/corekraft/kore/issues/4351)) ([ad2aedc](https://github.com/corekraft/kore/commit/ad2aedcb8a5e77498617d2646cd98da5005bc446))
* **harness:** refuse a judge spawn for a conflicting pull request ([#4384](https://github.com/corekraft/kore/issues/4384)) ([a46663b](https://github.com/corekraft/kore/commit/a46663b1b0162c20ed8f1c997a5318c8bce929a5))
* **harness:** refuse a pr open diff that fails the pattern-match check ([#4408](https://github.com/corekraft/kore/issues/4408)) ([ba2013c](https://github.com/corekraft/kore/commit/ba2013c3734d47c5c4cd7f07168dc1248607e4ba))
* **harness:** sync a bare clone of main for the host update ([#4397](https://github.com/corekraft/kore/issues/4397)) ([561af02](https://github.com/corekraft/kore/commit/561af0202b70e2c61e524aae27500b32d70a60d3))
* **harness:** wire the proof-run-gate scan into flag activate ([#4333](https://github.com/corekraft/kore/issues/4333)) ([eefabe6](https://github.com/corekraft/kore/commit/eefabe6853e8e447f97d64bae81adb684e9fe6f5))
* **images:** add the function that applies the registry read pull secret ([#4370](https://github.com/corekraft/kore/issues/4370)) ([2784f68](https://github.com/corekraft/kore/commit/2784f684f2b03f9e8f67f2fb0a3941f30efc0d25))
* **images:** copy the app images of a Service through the registry forward and verify them ([#4386](https://github.com/corekraft/kore/issues/4386)) ([e8aa29c](https://github.com/corekraft/kore/commit/e8aa29c114872a87e272ed11a86b78eff673ff58))
* **platform:** add the on-host mode of the platform preflight behind a flag ([#4389](https://github.com/corekraft/kore/issues/4389)) ([4588cd9](https://github.com/corekraft/kore/commit/4588cd9a376d1a9fbca6e373949128dcdcc99e04))
* **platform:** admit the external Gateway in the mesh and suborg policies ([#4377](https://github.com/corekraft/kore/issues/4377)) ([6f4ec6e](https://github.com/corekraft/kore/commit/6f4ec6eba9d2fca4db1060a655dbd6cf17f0c2a6)), closes [#4344](https://github.com/corekraft/kore/issues/4344)
* **platform:** declare the external Gateway and the internal domain in vps ([#4379](https://github.com/corekraft/kore/issues/4379)) ([98afcd6](https://github.com/corekraft/kore/commit/98afcd69e20d540df859609e1ca064345ce76202))
* **platform:** give the external Gateway the node port 30444 for port 443 ([#4373](https://github.com/corekraft/kore/issues/4373)) ([10b725d](https://github.com/corekraft/kore/commit/10b725d5c6e8a96e04a034f3c479b53b2110ad98))
* **platform:** let platform up take --on-host behind the flag ([#4433](https://github.com/corekraft/kore/issues/4433)) ([ac48780](https://github.com/corekraft/kore/commit/ac48780d5dbe9982469465a097da96890b56d474))


### Bug fixes

* **decision:** read a brief option that opens with a letter and a full stop ([#4369](https://github.com/corekraft/kore/issues/4369)) ([21a13da](https://github.com/corekraft/kore/commit/21a13dac4f1979f33a93aea3251944e2fdca67cd))
* **external-dns:** publish the public address for a route on a ListenerSet ([#4385](https://github.com/corekraft/kore/issues/4385)) ([4543712](https://github.com/corekraft/kore/commit/4543712cf998022f7148a831077e492375bd9f49))
* **harness:** read the judge-evidence section past a ## line, and name a failed read ([#4375](https://github.com/corekraft/kore/issues/4375)) ([3f5d7b2](https://github.com/corekraft/kore/commit/3f5d7b2311b181e10b740042c5ad764223997e19))
* **hosts:** rewrite each published port before connection tracking ([#4350](https://github.com/corekraft/kore/issues/4350)) ([504973b](https://github.com/corekraft/kore/commit/504973bba6a5069baef38fe493c371fb1ec09361))
* **vps:** fold the long clone message so vps-lint passes ([#4387](https://github.com/corekraft/kore/issues/4387)) ([7073852](https://github.com/corekraft/kore/commit/707385221cffe84b069dc8526f81edc7ef82a9df))


### Refactoring

* **agents:** split the writer's pull request step into short steps and a profile table ([#4383](https://github.com/corekraft/kore/issues/4383)) ([04358e9](https://github.com/corekraft/kore/commit/04358e9548079d0a2445b23d64fc82a2ae2ba98f))


### Documentation

* **decisions:** record the rule for a first-install change no flag can hold ([#4332](https://github.com/corekraft/kore/issues/4332)) ([5676ffc](https://github.com/corekraft/kore/commit/5676ffc242daf5414f387098cbfc2048d28eaffa))
* **evidence:** record the cluster-free replay reading and the capacity build scope ([#4422](https://github.com/corekraft/kore/issues/4422)) ([f7efcdd](https://github.com/corekraft/kore/commit/f7efcdd5715414b4d410492548cf03572a8ff2a1))
* **ideas:** record the idea that a writer clears its context between tickets ([#4419](https://github.com/corekraft/kore/issues/4419)) ([879f2ff](https://github.com/corekraft/kore/commit/879f2ff66002b6a526b815640e8d128328dc17da))

## [0.60.0](https://github.com/corekraft/kore/compare/v0.59.0...v0.60.0) (2026-12-10)


### Features

* **harness:** add the canary report domain module ([#4335](https://github.com/corekraft/kore/issues/4335)) ([95e9e93](https://github.com/corekraft/kore/commit/95e9e9389875fbf1446356c99fd3edc764243244))
* **harness:** name the shared run of a flag live run in the outcome record ([#4321](https://github.com/corekraft/kore/issues/4321)) ([63d552e](https://github.com/corekraft/kore/commit/63d552e17d0874eab79c5df45a36c36a219ee7ca))
* **images:** prepare the data for a copy of the app images of a Service ([#4323](https://github.com/corekraft/kore/issues/4323)) ([9914f84](https://github.com/corekraft/kore/commit/9914f8400b7734a0dc510323715327aa82b713fd))
* **platform:** add the host layer and on-host cluster preflight checks ([#4311](https://github.com/corekraft/kore/issues/4311)) ([0df4dec](https://github.com/corekraft/kore/commit/0df4decf1519bfd805d40777f6a2753089206e07))
* **platform:** turn gateway-namespace-marks on in vps ([#4313](https://github.com/corekraft/kore/issues/4313)) ([99a4bac](https://github.com/corekraft/kore/commit/99a4bac510407913551d5ca0b251c16640f32e81))


### Bug fixes

* **golden-path:** raise the shadow Job's retry limit ([#4316](https://github.com/corekraft/kore/issues/4316)) ([bd82bf4](https://github.com/corekraft/kore/commit/bd82bf48947513e6430d6102fd87b15afba2b2cb))


### Performance

* **harness:** count live sessions from one hc ls instead of one hc get per terminal ([#4324](https://github.com/corekraft/kore/issues/4324)) ([8412ca0](https://github.com/corekraft/kore/commit/8412ca04464ebc376b7d70ca81bf98561233d35e))


### Refactoring

* **harness:** read the host update commit facts through a given path getter ([#4285](https://github.com/corekraft/kore/issues/4285)) ([f234648](https://github.com/corekraft/kore/commit/f234648104af80166efe697a15cc01a4682aa3ef))


### Documentation

* **ideas:** add the proof idea for host-published-ports and correct one evidence line ([#4341](https://github.com/corekraft/kore/issues/4341)) ([3af1054](https://github.com/corekraft/kore/commit/3af1054af868e9cc4c0669a5c4c8ca9974a795dd)), closes [#4338](https://github.com/corekraft/kore/issues/4338)

## [0.59.0](https://github.com/corekraft/kore/compare/v0.58.0...v0.59.0) (2026-12-10)


### Features

* **harness:** add the proof-run-gate flag and its run-gate module, unwired ([#4317](https://github.com/corekraft/kore/issues/4317)) ([4eb9327](https://github.com/corekraft/kore/commit/4eb93274708b31ca5c43c081010107f1d554c8ff))
* **harness:** classify a pull request as light or full ([#4302](https://github.com/corekraft/kore/issues/4302)) ([94e4c0a](https://github.com/corekraft/kore/commit/94e4c0ac5d7a23e2e588ffa18617013f617e7a86))
* **harness:** compute from git which earlier heads a verdict may come from ([#4312](https://github.com/corekraft/kore/issues/4312)) ([f565f92](https://github.com/corekraft/kore/commit/f565f92b210ed794d1ed052a0bd5ea6320fd2eca))
* **harness:** link worktree dependencies from a shared hard-linked store behind a flag ([#4310](https://github.com/corekraft/kore/issues/4310)) ([919cbe4](https://github.com/corekraft/kore/commit/919cbe49f1716847722c81e49762f5dac131ef2a))
* **harness:** pick light merges for a review after merge and compute the limit ([#4295](https://github.com/corekraft/kore/issues/4295)) ([0195a5f](https://github.com/corekraft/kore/commit/0195a5f7f037388894e17e5a96184bca066b126f))
* **harness:** read the canary day files from the cluster ([#4218](https://github.com/corekraft/kore/issues/4218)) ([74cfd25](https://github.com/corekraft/kore/commit/74cfd25e09944e8c759c540bed251dbfd2cee795))
* **harness:** read the public GitHub API for the host update with no token ([#4286](https://github.com/corekraft/kore/issues/4286)) ([79f3866](https://github.com/corekraft/kore/commit/79f3866cf8e4292474b10883af35802b13ce6375))
* **harness:** turn worktree-dependency-store on in local ([#4326](https://github.com/corekraft/kore/issues/4326)) ([cfe79d8](https://github.com/corekraft/kore/commit/cfe79d87743f0c9de589a340181ae7c9fa28e1e6))
* **platform:** add the canary stream check helper ([#4309](https://github.com/corekraft/kore/issues/4309)) ([23a07eb](https://github.com/corekraft/kore/commit/23a07ebe5299d97a9ddc939594c1ad27a17eee67))


### Documentation

* **factory:** record that the judge runs on its own virtual machine ([#4257](https://github.com/corekraft/kore/issues/4257)) ([115095c](https://github.com/corekraft/kore/commit/115095c170100fcdfc16310bd3bd239f02b7d833))
* **platform-releases:** record that a timer on kore-vps rolls out the platform from main ([#4315](https://github.com/corekraft/kore/issues/4315)) ([fa6af69](https://github.com/corekraft/kore/commit/fa6af69410eab43a0dd19fd7a768ff1fc2147b0d))

## [0.58.0](https://github.com/corekraft/kore/compare/v0.57.0...v0.58.0) (2026-12-10)


### Features

* **golden-path:** compose the locked app image references for local behind golden-path-app-images ([#4222](https://github.com/corekraft/kore/issues/4222)) ([ad34bd0](https://github.com/corekraft/kore/commit/ad34bd034ff33ae3568f491af876fd94adff2286))
* **harness:** add the host update path getter and the stop switch reader ([#4240](https://github.com/corekraft/kore/issues/4240)) ([1f69135](https://github.com/corekraft/kore/commit/1f691355c36a3632500983883ba072abb3866f04))
* **platform:** declare corekraft.ca as the vps platform domain ([#4152](https://github.com/corekraft/kore/issues/4152)) ([98b9736](https://github.com/corekraft/kore/commit/98b9736617652d5b19fd339354bdd0b8d7b4194a))
* **platform:** turn k3s-packaged-addons-off on in vps ([#4060](https://github.com/corekraft/kore/issues/4060)) ([926f2d0](https://github.com/corekraft/kore/commit/926f2d0967714398a220ff0dd9f0e7c278784b92))


### Bug fixes

* **images:** name the copy fix when the copy check's verifier fails ([#4228](https://github.com/corekraft/kore/issues/4228)) ([63ee697](https://github.com/corekraft/kore/commit/63ee697f48f1ac4e33fdd61f98fb48a7ff5b6b98))


### Refactoring

* **harness:** move listDayFiles to its own module with its own spec ([#4227](https://github.com/corekraft/kore/issues/4227)) ([d7ca42a](https://github.com/corekraft/kore/commit/d7ca42a35242262665d6af9beadddc5b13e92167))

## [0.57.0](https://github.com/corekraft/kore/compare/v0.56.0...v0.57.0) (2026-12-09)


### Features

* **harness:** turn judge-activation on in local ([#4208](https://github.com/corekraft/kore/issues/4208)) ([3a9b696](https://github.com/corekraft/kore/commit/3a9b696801b82b715728a20840a29723f9ce7324))
* **platform:** turn in-cluster-ca on in vps ([#4197](https://github.com/corekraft/kore/issues/4197)) ([66688a9](https://github.com/corekraft/kore/commit/66688a97ebc7389a07df247772760af56dc09a96))


### Bug fixes

* **harness:** do not read a lone service name line as a flag in the feature-flagged check ([#4205](https://github.com/corekraft/kore/issues/4205)) ([c8a7385](https://github.com/corekraft/kore/commit/c8a7385ebf5b40aed888b10cbb1820c6282abdb2))


### Documentation

* **factory:** record the lone service name line rule as an idea and a decision ([#4207](https://github.com/corekraft/kore/issues/4207)) ([073cd8a](https://github.com/corekraft/kore/commit/073cd8ac55f8f9b1c71ba301ecd8e869cc2e9e4d))
* **names-certificates:** record the in-cluster-ca proof in vps ([#4210](https://github.com/corekraft/kore/issues/4210)) ([3ab90d6](https://github.com/corekraft/kore/commit/3ab90d695dd4d53eee79fa7c261c19e4b76ad3b1))

## [0.56.0](https://github.com/corekraft/kore/compare/v0.55.0...v0.56.0) (2026-12-09)


### Features

* **config:** require suborg-tenancy for the service-listener-sets flag ([#4178](https://github.com/corekraft/kore/issues/4178)) ([ced4678](https://github.com/corekraft/kore/commit/ced4678effc62834e493df9efbaba87e1e16a320))
* **delivery:** carry the service-listener-sets values in the Kore CLI ([#4177](https://github.com/corekraft/kore/issues/4177)) ([3bbf30f](https://github.com/corekraft/kore/commit/3bbf30f9ca805880ed0047d1d052a2c399d4f7b6)), closes [#3826](https://github.com/corekraft/kore/issues/3826)
* **delivery:** refuse an images.json path that leaves the app through a symlink ([#4090](https://github.com/corekraft/kore/issues/4090)) ([20a4e66](https://github.com/corekraft/kore/commit/20a4e66aab307f191dfdd746ed0af3331a8ce471))
* **golden-path-delivery:** render listener values in the workload chart behind a flag ([#4175](https://github.com/corekraft/kore/issues/4175)) ([5ee5d5d](https://github.com/corekraft/kore/commit/5ee5d5dede345923266a926636c8146e01d3f62a))
* **golden-path:** let golden-path-app-images apply to vps, and refuse it with no enforce policy ([#4054](https://github.com/corekraft/kore/issues/4054)) ([ee60d9a](https://github.com/corekraft/kore/commit/ee60d9a8c783d80b642a6a0dc950c616a423b4a0))
* **golden-path:** resolve a released digest against a release repository ([#4201](https://github.com/corekraft/kore/issues/4201)) ([c6dec69](https://github.com/corekraft/kore/commit/c6dec69e498cbf563bd30e170265d7ac0601128a)), closes [#3940](https://github.com/corekraft/kore/issues/3940)
* **golden-path:** serve the app's flags from the bff for the static frontend ([#4134](https://github.com/corekraft/kore/issues/4134)) ([f49b01a](https://github.com/corekraft/kore/commit/f49b01a21337584fa07ffaab1c63c9bc97d3d8e3))
* **harness:** add orchestrate self-update to run one update pass without the tick ([#4139](https://github.com/corekraft/kore/issues/4139)) ([16119f2](https://github.com/corekraft/kore/commit/16119f2d938464e3f0bcf1f6e93ca94184c5a5af))
* **harness:** add the evidence-on-actions flag and the route that reads it ([#4138](https://github.com/corekraft/kore/issues/4138)) ([d8f0327](https://github.com/corekraft/kore/commit/d8f0327e23cbced925ca4ad668dffdc9abd66405))
* **harness:** admit the evidence workflow's write scopes in the signer guard ([#4108](https://github.com/corekraft/kore/issues/4108)) ([80b7db7](https://github.com/corekraft/kore/commit/80b7db7018a7236d54852a16b10d88944b1751b5))
* **harness:** judge the host update accept rule over main ([#4040](https://github.com/corekraft/kore/issues/4040)) ([7ff27ca](https://github.com/corekraft/kore/commit/7ff27caad02aec188595914c0798ac4aafaed632))
* **harness:** let the judge land a flag activation outside local ([#4102](https://github.com/corekraft/kore/issues/4102)) ([302c4d2](https://github.com/corekraft/kore/commit/302c4d2244b121dd69a40c38ba42d6dd16fc4880))
* **harness:** run each ledger poll-github --every round as a child process ([#4150](https://github.com/corekraft/kore/issues/4150)) ([e9353c1](https://github.com/corekraft/kore/commit/e9353c1248af114abdd071d9f0470ae9b15b04db))
* **harness:** run each orchestrate self-update --every round as a child process ([#4143](https://github.com/corekraft/kore/issues/4143)) ([be4a500](https://github.com/corekraft/kore/commit/be4a50090d5e72bb74c60487df9de04af9a6ac56))
* **harness:** run pr evidence on the workflow when evidence-on-actions is on ([#4141](https://github.com/corekraft/kore/issues/4141)) ([9ef971f](https://github.com/corekraft/kore/commit/9ef971f0a72d4eca9f2625e02ba1449c9498984d))
* **harness:** start the evidence workflow and wait for its run ([#4127](https://github.com/corekraft/kore/issues/4127)) ([a4b05b4](https://github.com/corekraft/kore/commit/a4b05b49ccdb2eb94d16cd864a7393521b649e49))
* **harness:** take pr evidence arguments as one checked JSON list ([#4116](https://github.com/corekraft/kore/issues/4116)) ([f3ccbd7](https://github.com/corekraft/kore/commit/f3ccbd7cd10705b2ff2d867065a8b472090ff76f))
* **harness:** turn evidence-on-actions on in local ([#4160](https://github.com/corekraft/kore/issues/4160)) ([6f79d1a](https://github.com/corekraft/kore/commit/6f79d1a7a1fc856f030c97ff45447ecd7a92eefe))
* **images:** add the migration fields to the app image lock entry ([#4191](https://github.com/corekraft/kore/issues/4191)) ([6569645](https://github.com/corekraft/kore/commit/65696454a195fb3118ad39e17029a7049934dbd0)), closes [#4047](https://github.com/corekraft/kore/issues/4047)
* **images:** check that each app migration at a commit is expand-only ([#4200](https://github.com/corekraft/kore/issues/4200)) ([105adeb](https://github.com/corekraft/kore/commit/105adebbd2ea7fac43972c1b68ed189a710c290a))
* **images:** give each locked app digest to the enforce policy of its service ([#4118](https://github.com/corekraft/kore/issues/4118)) ([6fcf2f3](https://github.com/corekraft/kore/commit/6fcf2f3c45dc01906bc6b36d3e6dcc5895de1d73))
* **platform:** add a workflow that checks from outside that a node port is closed ([#4086](https://github.com/corekraft/kore/issues/4086)) ([3ffeb28](https://github.com/corekraft/kore/commit/3ffeb28eaad006e56e46a8af699ed0380968b46d))
* **platform:** count a primary database claim in either namespace of a service as applied ([#4189](https://github.com/corekraft/kore/issues/4189)) ([e9678b2](https://github.com/corekraft/kore/commit/e9678b24d3e703728ed6df62f766ca804372621d))
* **platform:** name the source repository in the Undercurrent Service record ([#4194](https://github.com/corekraft/kore/issues/4194)) ([3119c05](https://github.com/corekraft/kore/commit/3119c05ac6d22e940ba4dc2884364e6009704634))
* **platform:** refuse a Gateway Service node port or type while host-published-ports is off ([#4195](https://github.com/corekraft/kore/issues/4195)) ([1838908](https://github.com/corekraft/kore/commit/1838908612bbd923855cb14998c4c648b7abb989))
* **platform:** refuse an apply that moves a service namespace while the old one holds it ([#4193](https://github.com/corekraft/kore/issues/4193)) ([d49d8dd](https://github.com/corekraft/kore/commit/d49d8dd27ae41eff5690f568c2fbaa04dcb98abe)), closes [#3874](https://github.com/corekraft/kore/issues/3874)
* **platform:** refuse an apply that moves a service namespace while the old one holds it ([#4196](https://github.com/corekraft/kore/issues/4196)) ([8f07972](https://github.com/corekraft/kore/commit/8f079729cc1db03561a4c5611446664b29ccf82f))
* **platform:** retry a transient API error at the longer bound in the status wait ([#4185](https://github.com/corekraft/kore/issues/4185)) ([358b03a](https://github.com/corekraft/kore/commit/358b03a4b5cef4103fa27eadb395853ab52efdee))
* **reboot:** stop the agent panes with --window inside the window, behind kernel-reboot-in-window ([#4122](https://github.com/corekraft/kore/issues/4122)) ([3e5dc58](https://github.com/corekraft/kore/commit/3e5dc587baca6ac6cf6b17c3bbf74aab31363466))


### Bug fixes

* **config:** let a managed host that lists the k3s host flag declare the k3s CRD groups ([#4176](https://github.com/corekraft/kore/issues/4176)) ([deea460](https://github.com/corekraft/kore/commit/deea460c653f8c6c898224c6088b8ecb067e723a))
* **harness:** count a kore-vps live run for vps behind flag-proof-kube-context ([#4013](https://github.com/corekraft/kore/issues/4013)) ([40d76db](https://github.com/corekraft/kore/commit/40d76dbca535c6d1d17d63f6fa3af4f4b1c81cf0))
* **harness:** drop terminal color codes from pr evidence output ([#4162](https://github.com/corekraft/kore/issues/4162)) ([48d9936](https://github.com/corekraft/kore/commit/48d9936157e6c4c138980e6aab6d0f4957cdb001))
* **harness:** let the feature-flagged check ignore a prerequisite in a requires list ([#4186](https://github.com/corekraft/kore/issues/4186)) ([c25a46b](https://github.com/corekraft/kore/commit/c25a46b2f6bc7efccb3c8111dae0fe49495423a5))
* **harness:** narrow the role-worktree guard allows the challenger broke ([#4140](https://github.com/corekraft/kore/issues/4140)) ([03bdc70](https://github.com/corekraft/kore/commit/03bdc704d5a10685e2bdb3602a0123ac0e23e351))
* **harness:** read the judge upstream gate call outside comments, strings and declarations ([#4170](https://github.com/corekraft/kore/issues/4170)) ([2a71bd1](https://github.com/corekraft/kore/commit/2a71bd19e6cdcd3a67d65fac46d78a9f91498575))
* **harness:** say a dark-launched flag turns on through harness flag activate ([#4156](https://github.com/corekraft/kore/issues/4156)) ([96aec89](https://github.com/corekraft/kore/commit/96aec8966416d1036e2e57b299261337615ad9d4))
* **hosts:** let a reply through the vps node-port drop ([#4105](https://github.com/corekraft/kore/issues/4105)) ([3cb8bd8](https://github.com/corekraft/kore/commit/3cb8bd8e15809260dd2c0cc98df820e56f61757e))
* **platform:** give each status component a fair retry with a cap for the run ([#4188](https://github.com/corekraft/kore/issues/4188)) ([92fc683](https://github.com/corekraft/kore/commit/92fc6833ecccc063484ea46bf1e475509147f15b))
* **platform:** give the vps internal Gateway a node port and refuse it without host-published-ports ([#4085](https://github.com/corekraft/kore/issues/4085)) ([1182b96](https://github.com/corekraft/kore/commit/1182b9697a9458b77107275c2516935f05170413))
* **platform:** mark the gateway namespace for Helm on a non-local up ([#4084](https://github.com/corekraft/kore/issues/4084)) ([8bd777b](https://github.com/corekraft/kore/commit/8bd777bd7c290ca2c6d63a8a2a2d772ab85fc1ff))
* **platform:** retry a transient helm status error in the gated release check ([#4187](https://github.com/corekraft/kore/issues/4187)) ([33a2e44](https://github.com/corekraft/kore/commit/33a2e44d4c4c83efccbda19a510e00a13efc8d1e))


### Performance

* **harness:** add an incremental ledger index for the pollers ([#4106](https://github.com/corekraft/kore/issues/4106)) ([7708af9](https://github.com/corekraft/kore/commit/7708af97c8c4edcabb41c348cb1df8c6087a43d4))
* **harness:** make a ledger poll read only the new tail ([#4110](https://github.com/corekraft/kore/issues/4110)) ([e89e1ac](https://github.com/corekraft/kore/commit/e89e1ac4a54ac04174a5edfcde28228fe1b321bb))


### Refactoring

* **harness:** move the judge flag read out of hints ([#4204](https://github.com/corekraft/kore/issues/4204)) ([b7ee69a](https://github.com/corekraft/kore/commit/b7ee69a1c880fcbf782ed3ca93f6d663f755b9d4))


### Documentation

* **agents:** name the reboot-window exception to close only your own terminals ([#4114](https://github.com/corekraft/kore/issues/4114)) ([c0b51bb](https://github.com/corekraft/kore/commit/c0b51bb7b63b66d563b253c6794672f2d11397f5))
* **app-flags:** accept the git record as the app's view of its flag outcomes ([#4124](https://github.com/corekraft/kore/issues/4124)) ([145e1b7](https://github.com/corekraft/kore/commit/145e1b7fb5b4148015e99c09b544f6887559276d))
* **cli:** decide the Kore CLI's built mechanics as capabilities ([#4132](https://github.com/corekraft/kore/issues/4132)) ([b489723](https://github.com/corekraft/kore/commit/b48972352a8aada8d36f99133c160c6d56ddc2bc))
* **database-change:** say that the migration hooks run in the Sync phase ([#4061](https://github.com/corekraft/kore/issues/4061)) ([67b7b69](https://github.com/corekraft/kore/commit/67b7b69fd952547190b7e890600654320663ec9f))
* **decisions:** record that a vps flag may turn on by the merge that is its live run ([#4151](https://github.com/corekraft/kore/issues/4151)) ([9dd7709](https://github.com/corekraft/kore/commit/9dd77098b1e42e9e181d5342da1ab4c1e12e0d9a))
* **golden-path:** record the BFF sign-in as an accepted decision ([#4131](https://github.com/corekraft/kore/issues/4131)) ([935dca4](https://github.com/corekraft/kore/commit/935dca4a546aa6bd43a924dcc0f637c403bb6f34))
* **golden-path:** record the KEDA request-rate scaling decision as 0243 ([#4183](https://github.com/corekraft/kore/issues/4183)) ([fb171e9](https://github.com/corekraft/kore/commit/fb171e99e57496af0ab4ff24a4629bb3c3ed4003))
* **plans:** add the undercurrent on corekraft.ca plan and supersede two plans ([#4142](https://github.com/corekraft/kore/issues/4142)) ([7efac0a](https://github.com/corekraft/kore/commit/7efac0a462ecae0c94d41de0691d1f1087f2cd9b))
* **plans:** keep the blocked-by edges of the undercurrent plan correct ([#4153](https://github.com/corekraft/kore/issues/4153)) ([09a8722](https://github.com/corekraft/kore/commit/09a87224cc459eb2710f0bff41f1e3d4b520c3b8))
* run live proofs only on kore-vps, never on kore-agents ([#3966](https://github.com/corekraft/kore/issues/3966)) ([efebbde](https://github.com/corekraft/kore/commit/efebbde500964257150be8c0696de7deaefa3aa3))

## [0.55.0](https://github.com/corekraft/kore/compare/v0.54.0...v0.55.0) (2026-12-09)


### Features

* **images:** lock the CI-signed app images with kore images lock ([#4069](https://github.com/corekraft/kore/issues/4069)) ([43b9190](https://github.com/corekraft/kore/commit/43b91906a2bec4c7f7b1891146e255f2c9053433))
* **tofu:** add the cloudflare r2 backup bucket stack ([#4107](https://github.com/corekraft/kore/issues/4107)) ([a8d12b7](https://github.com/corekraft/kore/commit/a8d12b7d961d67b3361fba1cdbd930cb40583680))


### Bug fixes

* **harness:** close merge spans at each pull request's own merge ([#4091](https://github.com/corekraft/kore/issues/4091)) ([4d6c1ec](https://github.com/corekraft/kore/commit/4d6c1ecc93de5a0009bf3b2a78cf9a8709f8efad))
* **harness:** repair the command and the link in the writer's review-rule examples ([#4103](https://github.com/corekraft/kore/issues/4103)) ([a449f8c](https://github.com/corekraft/kore/commit/a449f8c68d9f3632f09e459675bfe306d0d4a793))


### Performance

* **harness:** run only the changed files' own specs at commit, not every spec that imports them ([#4100](https://github.com/corekraft/kore/issues/4100)) ([9f04f13](https://github.com/corekraft/kore/commit/9f04f1380b2ecd13e6f6a475569408964655ccc5))

## [0.54.0](https://github.com/corekraft/kore/compare/v0.53.0...v0.54.0) (2026-12-09)


### Features

* **backup:** hand the platform-owned keycloak-db to the backup job and its password copy ([#3763](https://github.com/corekraft/kore/issues/3763)) ([e0be655](https://github.com/corekraft/kore/commit/e0be655a80439da6461579aaafcebb6c341a0ef0))
* **canary:** list the prober day files with a named context ([#3905](https://github.com/corekraft/kore/issues/3905)) ([e00296d](https://github.com/corekraft/kore/commit/e00296d74f80d5d541f353559ba167a256480694))
* **delivery:** accept a Jib image in the images.json of an app ([#4043](https://github.com/corekraft/kore/issues/4043)) ([14cd51e](https://github.com/corekraft/kore/commit/14cd51e90f9b7dc176fb93b493fcd9c347e45494))
* **delivery:** build a Jib image in the platform app images workflow ([#4059](https://github.com/corekraft/kore/issues/4059)) ([5721000](https://github.com/corekraft/kore/commit/5721000450d6be9f4bcb762fd5136b094efacba0))
* **delivery:** deliver services from their records into their suborg namespaces ([#3888](https://github.com/corekraft/kore/issues/3888)) ([4110ef9](https://github.com/corekraft/kore/commit/4110ef9b2c55b8d33ba5a71a1d09f95f3febfcc8))
* **golden-path:** let the app pods of a Service pull with a registry secret ([#4041](https://github.com/corekraft/kore/issues/4041)) ([d0dd588](https://github.com/corekraft/kore/commit/d0dd5885ec7184d865b96ffef326f4b671a26824)), closes [#4016](https://github.com/corekraft/kore/issues/4016) [#3481](https://github.com/corekraft/kore/issues/3481)
* **golden-path:** let the delivery chart take app images for one Service ([#3930](https://github.com/corekraft/kore/issues/3930)) ([97dc29c](https://github.com/corekraft/kore/commit/97dc29c4e95b10eb803c7076dc1223bf1a408cb8)), closes [#3925](https://github.com/corekraft/kore/issues/3925)
* **golden-path:** pass a migration to the workload behind three flags ([#3982](https://github.com/corekraft/kore/issues/3982)) ([1fd3270](https://github.com/corekraft/kore/commit/1fd3270f3b5dace47277b456f7226c17a2f6e5f4))
* **golden-path:** set KORE_IMAGE_DIGEST on each golden-path container ([#3913](https://github.com/corekraft/kore/issues/3913)) ([526d7cf](https://github.com/corekraft/kore/commit/526d7cff2ff19ad7887c6162d084cce84ec79e8e))
* **harness:** audit unit specs that leave a behaving dependency real ([#4035](https://github.com/corekraft/kore/issues/4035)) ([1d70f6b](https://github.com/corekraft/kore/commit/1d70f6b51bbf1072a832fffca9ce2e7fdba7b01a))
* **harness:** fail the pr-declaration check on a bad declaration behind pr-declaration-blocks ([#4022](https://github.com/corekraft/kore/issues/4022)) ([7c5bf2e](https://github.com/corekraft/kore/commit/7c5bf2e668ae2300d61dda140c9b4f2f05cfa01c))
* **harness:** list evidence whose named tests do not prove the change behind judge-evidence-valid ([#3903](https://github.com/corekraft/kore/issues/3903)) ([a26a136](https://github.com/corekraft/kore/commit/a26a13624b1e6f62fd57583a16b96b4aa557500b))
* **harness:** merge a release pull request through the judge gates ([#3904](https://github.com/corekraft/kore/issues/3904)) ([b76a642](https://github.com/corekraft/kore/commit/b76a64203099c7fa9bc5d424202082c42be2e61d))
* **harness:** turn judge-evidence-valid on in local ([#3908](https://github.com/corekraft/kore/issues/3908)) ([dc8b71a](https://github.com/corekraft/kore/commit/dc8b71a5d89da201d57dc6a46c1ebecbe956a939))
* **harness:** turn pr-declaration-blocks on in local ([#4026](https://github.com/corekraft/kore/issues/4026)) ([f04f90e](https://github.com/corekraft/kore/commit/f04f90ebf6cf159801f20dd2e32d5319c4408225))
* **harness:** turn unit-spec-mock-lint on in local ([#4053](https://github.com/corekraft/kore/issues/4053)) ([8c2e2e3](https://github.com/corekraft/kore/commit/8c2e2e30eaef86e518f16ff418283d9d22ef4a41))
* **images:** check the keyless signature and attestations of each locked app image ([#4039](https://github.com/corekraft/kore/issues/4039)) ([6d80212](https://github.com/corekraft/kore/commit/6d802129fea21261fde526ce950e6487e82bcd03))
* **images:** declare golden-path-app-images and the app image lock ([#3929](https://github.com/corekraft/kore/issues/3929)) ([7476b9b](https://github.com/corekraft/kore/commit/7476b9b5455826e938932ff7823028b6478584e7))
* **images:** give the in-cluster reference of a locked app image ([#4034](https://github.com/corekraft/kore/issues/4034)) ([f1c6873](https://github.com/corekraft/kore/commit/f1c687383f16615a5fae49ab064bfd5bf3eee57b)), closes [#4023](https://github.com/corekraft/kore/issues/4023)
* **images:** read the source repository of a Service record ([#4044](https://github.com/corekraft/kore/issues/4044)) ([8c4b6d1](https://github.com/corekraft/kore/commit/8c4b6d1390208b460054df4b502913922edc5883)), closes [#4037](https://github.com/corekraft/kore/issues/4037) [#3481](https://github.com/corekraft/kore/issues/3481)
* **images:** trust app workflow subjects and attest app images behind app-image-trust ([#3918](https://github.com/corekraft/kore/issues/3918)) ([cd99d9f](https://github.com/corekraft/kore/commit/cd99d9f1df7a44687132e687107dbc0b98b6f924))
* **platform:** add the undercurrent-db claim to the undercurrent Service record ([#3953](https://github.com/corekraft/kore/issues/3953)) ([eb42340](https://github.com/corekraft/kore/commit/eb423406f25e2e6c87efd74bb465068a4692a1ad))
* **platform:** deliver undercurrent in local after its live run ([#3910](https://github.com/corekraft/kore/issues/3910)) ([bef8b50](https://github.com/corekraft/kore/commit/bef8b508d1ce7c2599207c19711aa0d2c0c24fca))
* **platform:** gate the k3s packaged add-on disables behind a vps flag ([#4008](https://github.com/corekraft/kore/issues/4008)) ([413fea9](https://github.com/corekraft/kore/commit/413fea97ed5f35f48fba92d5c35fd13b562c9e47))
* **platform:** give the vps overlay its istio-cni values file ([#3969](https://github.com/corekraft/kore/issues/3969)) ([7062d12](https://github.com/corekraft/kore/commit/7062d1274c4ff92e9d4941729a611e4bd349d73a)), closes [#3960](https://github.com/corekraft/kore/issues/3960)


### Bug fixes

* **cli:** keep the line break after a redacted block before the next document ([#3409](https://github.com/corekraft/kore/issues/3409)) ([1a092ad](https://github.com/corekraft/kore/commit/1a092ad62c949098104ecee67f3c2ef44561a214)), closes [#3406](https://github.com/corekraft/kore/issues/3406)
* **delivery:** read app image sign logs with escape sequences allowed ([#3901](https://github.com/corekraft/kore/issues/3901)) ([36a59d6](https://github.com/corekraft/kore/commit/36a59d641e540774590e92edc014c627b9b648aa)), closes [#3893](https://github.com/corekraft/kore/issues/3893)
* **harness:** precheck matches feature-flagged to a diff gated upstream by a refusal ([#3850](https://github.com/corekraft/kore/issues/3850)) ([de0eb5b](https://github.com/corekraft/kore/commit/de0eb5b34b1792757d19fc57db765536230c2616))
* **harness:** retry the none replay's GitHub reads after a server error ([#3906](https://github.com/corekraft/kore/issues/3906)) ([1945b4c](https://github.com/corekraft/kore/commit/1945b4cdc8876580a2ebb22d1b9fa9f3b3ef659d))
* **judge:** read folder lists of a very large pull request from github ([#3912](https://github.com/corekraft/kore/issues/3912)) ([88c70ac](https://github.com/corekraft/kore/commit/88c70ac0559da3d3ed3f996ff1812899fa443f58))
* **platform:** hand the canary prober its values while its flag is off ([#4057](https://github.com/corekraft/kore/issues/4057)) ([6719b12](https://github.com/corekraft/kore/commit/6719b1259562fa9fe69624da9df33cc5a9772488))
* **platform:** let the vps preflight host check take thirty minutes ([#4064](https://github.com/corekraft/kore/issues/4064)) ([8844eb4](https://github.com/corekraft/kore/commit/8844eb43c618fd1da3246f9368bc0b8376781d3a))


### Performance

* **harness:** find a session report's record by the terminal's hc name ([#4080](https://github.com/corekraft/kore/issues/4080)) ([8fddffc](https://github.com/corekraft/kore/commit/8fddffcbe79b7d23e1ff1e21598dd73bf0e7993c))
* **harness:** read one session record per hook call, not every record ([#4073](https://github.com/corekraft/kore/issues/4073)) ([f67a3ac](https://github.com/corekraft/kore/commit/f67a3acfc782f64f47f71cc7160eb638e42cbc12))


### Documentation

* **ideas:** file each send-back friction finding as an idea ([#4007](https://github.com/corekraft/kore/issues/4007)) ([f35d8fb](https://github.com/corekraft/kore/commit/f35d8fb57f004a5324d3057d74e65cc67fa20a87))
* **ideas:** file naming each send-back's friction cause as an idea ([#3957](https://github.com/corekraft/kore/issues/3957)) ([a479199](https://github.com/corekraft/kore/commit/a479199dc051284189eba25dbfec5c79f923c22d))
* **ideas:** file the in-cluster-ca proof in vps as an idea ([#3963](https://github.com/corekraft/kore/issues/3963)) ([bba28d9](https://github.com/corekraft/kore/commit/bba28d9dc1711f07d36c63a4197c1194e10901c9))
* **ideas:** file the vps proof ideas for the first setup of kore-vps ([#4033](https://github.com/corekraft/kore/issues/4033)) ([94ad52a](https://github.com/corekraft/kore/commit/94ad52a95f1715c8084616d49e891ce3b3d67cee))
* **ideas:** park moving judge-evidence to enforce as an idea ([#3952](https://github.com/corekraft/kore/issues/3952)) ([0569e1a](https://github.com/corekraft/kore/commit/0569e1a410d2b8e6948f705b307dbfa804edc9d2))
* **judge:** tell the judge to check the proof and the closing link of a none fix ([#3917](https://github.com/corekraft/kore/issues/3917)) ([84ec593](https://github.com/corekraft/kore/commit/84ec593bbcb12b358cecbb568cdf804a2977d1a6))
* name the identity-check decision AGENTS.md cites instead of a decision number that does not exist ([#3972](https://github.com/corekraft/kore/issues/3972)) ([b3e0cfb](https://github.com/corekraft/kore/commit/b3e0cfb064813b9fd3a5c18a6b12170030dda4ce))
* **plan:** record one dated exception to walking skeleton first ([#3941](https://github.com/corekraft/kore/issues/3941)) ([bd2bd1a](https://github.com/corekraft/kore/commit/bd2bd1a47fd857904dcd0eafcf1f292412469762))

## [0.53.0](https://github.com/corekraft/kore/compare/v0.52.0...v0.53.0) (2026-12-08)


### Features

* **canary:** hand the prober chart its image, page address and local ca ([#3841](https://github.com/corekraft/kore/issues/3841)) ([c347d2b](https://github.com/corekraft/kore/commit/c347d2bfc32371c79d474694fa47ba7fa930a18a))
* **config:** refuse a Service record whose organization an environment does not declare ([#3879](https://github.com/corekraft/kore/issues/3879)) ([f3c1b5a](https://github.com/corekraft/kore/commit/f3c1b5a00a8fbae352eef024203a20866ba4e50b))
* **golden-path:** read the mounted flag file in the kotlin-bff template ([#3810](https://github.com/corekraft/kore/issues/3810)) ([bdd3310](https://github.com/corekraft/kore/commit/bdd33108505088a84342e634994ee5dae57259bb))
* **golden-path:** run the migration hooks after the database claim ([#3836](https://github.com/corekraft/kore/issues/3836)) ([3eb25ec](https://github.com/corekraft/kore/commit/3eb25ec28d9edf702690ba7f2017fb0a2bb4a815))
* **guard:** audit kubectl exec outside its read-only form ([#3839](https://github.com/corekraft/kore/issues/3839)) ([cf9762e](https://github.com/corekraft/kore/commit/cf9762e165a12d572e4b7b7bd59b5226b03f9e6e))
* **harness:** count the decisions that the decision schedule gets made ([#3862](https://github.com/corekraft/kore/issues/3862)) ([c7d8a77](https://github.com/corekraft/kore/commit/c7d8a77203bd085e68c429124ba23c81cf1b4d5f))
* **harness:** prove the content of a release pull request ([#3885](https://github.com/corekraft/kore/issues/3885)) ([c391532](https://github.com/corekraft/kore/commit/c391532bbe7fbd8be754babe17715e647b618044))
* **harness:** start the advisor from the decision schedule ([#3855](https://github.com/corekraft/kore/issues/3855)) ([ee30391](https://github.com/corekraft/kore/commit/ee30391ed9be87184d694615f7acd1d7fcc1e4c9))
* **harness:** stop agent panes in the reboot window, behind a flag ([#3764](https://github.com/corekraft/kore/issues/3764)) ([302b846](https://github.com/corekraft/kore/commit/302b846d562fe0e7cbec50868664afd45c7892a0))
* **images:** add the app images proof script with rehearse and run modes ([#3798](https://github.com/corekraft/kore/issues/3798)) ([a699672](https://github.com/corekraft/kore/commit/a699672f55da76934e7db76e2f46545af6843afa))
* **images:** record the canary prober image in the approved list ([#3889](https://github.com/corekraft/kore/issues/3889)) ([03bd6f9](https://github.com/corekraft/kore/commit/03bd6f9c9f062d99a60ba2407bd21a452a65fc94))
* **platform:** add a shared Gateway listener for each declared suborg ([#3877](https://github.com/corekraft/kore/issues/3877)) ([6ff0e67](https://github.com/corekraft/kore/commit/6ff0e6777d5d4bf34b24f0f6e92a6eb65cf6b425)), closes [#3853](https://github.com/corekraft/kore/issues/3853) [#3481](https://github.com/corekraft/kore/issues/3481)
* **platform:** add a wildcard certificate for each declared suborg on the shared gateway ([#3856](https://github.com/corekraft/kore/issues/3856)) ([acdccf2](https://github.com/corekraft/kore/commit/acdccf2970e03e12498a0e20104d8ec713a4d832))
* **platform:** add the undercurrent Service record in the suborg canary ([#3840](https://github.com/corekraft/kore/issues/3840)) ([34fd4f0](https://github.com/corekraft/kore/commit/34fd4f0ed3b6344889e294f6420f1a8d3e3a6c2f))


### Bug fixes

* **harness:** drop stale hook requests and give the agents vm 7 cpus ([#3843](https://github.com/corekraft/kore/issues/3843)) ([bcd4735](https://github.com/corekraft/kore/commit/bcd47356914b8b84c051caff579ad7a0a634e93c))
* **judge:** close the gaps in the none rule before judge-pattern-none turns on ([#3829](https://github.com/corekraft/kore/issues/3829)) ([873723d](https://github.com/corekraft/kore/commit/873723d4f7a2f2ff8aa1902f572258f3bfb556d9))


### Performance

* **harness:** remember git checkout locations and give each session its own hook server ([#3897](https://github.com/corekraft/kore/issues/3897)) ([0ddf5e3](https://github.com/corekraft/kore/commit/0ddf5e3c98ef9e750181f249f8a0c84130d65247))


### Documentation

* **plans:** build the undercurrent frontend with react and typescript ([#3860](https://github.com/corekraft/kore/issues/3860)) ([f3e1a92](https://github.com/corekraft/kore/commit/f3e1a92a94a870f274243861c7407a8cc2207789))
* **plans:** name vitest and mockk as the undercurrent test tools ([#3873](https://github.com/corekraft/kore/issues/3873)) ([7c1fc88](https://github.com/corekraft/kore/commit/7c1fc8830e6a5f727feffd56394f0144c6398e22))

## [0.52.0](https://github.com/corekraft/kore/compare/v0.51.0...v0.52.0) (2026-12-07)


### Features

* **canary:** add a log reader that mounts the prober's logs read-only ([#3789](https://github.com/corekraft/kore/issues/3789)) ([553e6c9](https://github.com/corekraft/kore/commit/553e6c960fa1f45ab182854be6320bb047f4b313))
* **canary:** add the canary prober component to the catalog and readiness list ([#3811](https://github.com/corekraft/kore/issues/3811)) ([b357f9f](https://github.com/corekraft/kore/commit/b357f9fd5aecd2c1452fbceabe9f5e6260de898d))
* **delivery:** decide the shadow migration before the real one behind a flag ([#3812](https://github.com/corekraft/kore/issues/3812)) ([9fe6d5a](https://github.com/corekraft/kore/commit/9fe6d5a1290b73e9358be2708dd4d5ea3cf1e197))
* **delivery:** pass spec.databases to the workload behind golden-path-databases ([#3819](https://github.com/corekraft/kore/issues/3819)) ([1cb86c9](https://github.com/corekraft/kore/commit/1cb86c94d94aef80380a8f07681b80a8c0adfadb))
* **golden-path:** render one database claim for each databases entry ([#3806](https://github.com/corekraft/kore/issues/3806)) ([b284ff9](https://github.com/corekraft/kore/commit/b284ff955718570d4293c28c4c3b56e87d6924fb))
* **harness:** add five money-screen patterns from the keep-rule ruling ([#3801](https://github.com/corekraft/kore/issues/3801)) ([fa799f5](https://github.com/corekraft/kore/commit/fa799f59c7036984d50d8f59dd113f31cb95efd0))
* **harness:** count down minutes from canary records ([#3825](https://github.com/corekraft/kore/issues/3825)) ([fc276ff](https://github.com/corekraft/kore/commit/fc276ff22c192d8b15faca00a272fcd5682ffc89))
* **harness:** hold a brief on "cost" only when it means spending ([#3808](https://github.com/corekraft/kore/issues/3808)) ([631150a](https://github.com/corekraft/kore/commit/631150a035f7f031a52d26d70f447a3f367ec008))
* **harness:** hold vendor add-ons and usage-based costs ([#3817](https://github.com/corekraft/kore/issues/3817)) ([d1feafd](https://github.com/corekraft/kore/commit/d1feafd539134df34ce0d84381960038c444c759))
* **harness:** keep only money and charter briefs with the owner ([#3813](https://github.com/corekraft/kore/issues/3813)) ([a8eee15](https://github.com/corekraft/kore/commit/a8eee15d906b97414a87b0fd0137560181454e88))
* **name-serving:** render each service's route and ListenerSets behind service-listener-sets ([#3807](https://github.com/corekraft/kore/issues/3807)) ([727e24c](https://github.com/corekraft/kore/commit/727e24c0df692cd21ad9d99dd6777a2880cba075))
* **platform:** call the destroy backup guard from platform destroy ([#3685](https://github.com/corekraft/kore/issues/3685)) ([476ee74](https://github.com/corekraft/kore/commit/476ee740a2e66f541979742fe78799ec97bfbde7))
* **release:** build, sign and lock the canary-prober image ([#3784](https://github.com/corekraft/kore/issues/3784)) ([3a7fbc4](https://github.com/corekraft/kore/commit/3a7fbc4315dab5acedf4882cf0a92216b5075472))
* **suborgs:** add the canary suborg record to the local environment ([#3791](https://github.com/corekraft/kore/issues/3791)) ([2589b08](https://github.com/corekraft/kore/commit/2589b0852d751d4371ecb1c842e1c3991e48118b))


### Bug fixes

* **harness:** hold a default on the money screen, counter-arguments included ([#3790](https://github.com/corekraft/kore/issues/3790)) ([713d4f7](https://github.com/corekraft/kore/commit/713d4f7ab53e22e849184c06be21afa68c56c6d5))
* **reboot:** match both pane-stop refusals in the reboot stop rescue ([#3833](https://github.com/corekraft/kore/issues/3833)) ([e7e778f](https://github.com/corekraft/kore/commit/e7e778f5081257cb0a54a93986471a8651da37e8)), closes [#3778](https://github.com/corekraft/kore/issues/3778)

## [0.51.0](https://github.com/corekraft/kore/compare/v0.50.0...v0.51.0) (2026-12-07)


### Features

* **app-flags:** validate an app's flag state against its manifest ([#3488](https://github.com/corekraft/kore/issues/3488)) ([4a55c31](https://github.com/corekraft/kore/commit/4a55c318fc3645992d390e58c9031bf99b2947af))
* **backup:** add the drill record writer behind database-backups ([#3468](https://github.com/corekraft/kore/issues/3468)) ([7f7b9c8](https://github.com/corekraft/kore/commit/7f7b9c81724a98e363d7783a992ef04bc0a346ba))
* **backup:** dump every handed database in one kore-backup run ([#3648](https://github.com/corekraft/kore/issues/3648)) ([5e7db7f](https://github.com/corekraft/kore/commit/5e7db7f8bffff4beb3484db5c53fd922d5cf1f88))
* **backup:** gate the destroy on restorable backups behind database-backups ([#3644](https://github.com/corekraft/kore/issues/3644)) ([ccd2b2f](https://github.com/corekraft/kore/commit/ccd2b2fa3fff7fdc2c8b78e25a025d234bcd0c57))
* **backup:** hand each service's backed-up databases to the backup job ([#3499](https://github.com/corekraft/kore/issues/3499)) ([a426471](https://github.com/corekraft/kore/commit/a42647119ea266b25063d8d757c011914a8e2a66))
* **backup:** list the databases the rollout gate backs up ([#3445](https://github.com/corekraft/kore/issues/3445)) ([#3562](https://github.com/corekraft/kore/issues/3562)) ([caaacb2](https://github.com/corekraft/kore/commit/caaacb2a41d03b0786716b359170351a1df32919))
* **canary:** add the canary-prober chart with its CronJob ([#3779](https://github.com/corekraft/kore/issues/3779)) ([d885b69](https://github.com/corekraft/kore/commit/d885b697e95ebc53572b709cf7fe8d77774bde1c))
* **canary:** append each prober record to the log of its UTC day ([#3623](https://github.com/corekraft/kore/issues/3623)) ([3525905](https://github.com/corekraft/kore/commit/352590535e6c4eb232d6e0f0b36ae21a69d89a24))
* **canary:** give the prober a retained volume for its logs ([#3783](https://github.com/corekraft/kore/issues/3783)) ([1f5f7ba](https://github.com/corekraft/kore/commit/1f5f7baf95d9995530100f646a8e61828d4047e2))
* **canary:** run one probe of the service page into a record ([#3772](https://github.com/corekraft/kore/issues/3772)) ([dbb4c12](https://github.com/corekraft/kore/commit/dbb4c121464365b813d1c84e9396b4f059c6a408))
* **canary:** wire the prober entry point the CronJob runs ([#3782](https://github.com/corekraft/kore/issues/3782)) ([2869654](https://github.com/corekraft/kore/commit/28696549f3f56dcee33ec858811012ecfecbae56))
* **cli:** read the throwaway admin password for offline platform render ([#3631](https://github.com/corekraft/kore/issues/3631)) ([72d1d3e](https://github.com/corekraft/kore/commit/72d1d3e27b2f228649e021222d750a57c235aba0))
* **cluster:** define the canary prober record and its JSON Schema ([#3569](https://github.com/corekraft/kore/issues/3569)) ([d03473c](https://github.com/corekraft/kore/commit/d03473c351b17f0621abcd5b7918a93b15defd9d))
* **config:** carry each service's backed-up database names in the backup facts ([#3474](https://github.com/corekraft/kore/issues/3474)) ([744ef8e](https://github.com/corekraft/kore/commit/744ef8e80ed3fd7ebb581ad5e8226f09d6215275))
* **decision:** route a doubted brief the owner does not keep to the advisor ([#3593](https://github.com/corekraft/kore/issues/3593)) ([71415e6](https://github.com/corekraft/kore/commit/71415e639e482841ae00bf74ebc7453edb876949)), closes [#3268](https://github.com/corekraft/kore/issues/3268)
* **decision:** route a no-default brief the owner does not keep to the advisor ([#3470](https://github.com/corekraft/kore/issues/3470)) ([61a2ec4](https://github.com/corekraft/kore/commit/61a2ec48b9b6013f7239a97a2d3baa59152d22f1))
* **flags:** add the canary-prober flag, off in every tracked overlay ([#3780](https://github.com/corekraft/kore/issues/3780)) ([b169d7d](https://github.com/corekraft/kore/commit/b169d7ddc4565304a4bc8c9b40d05ca2f14d3d96))
* **golden-path:** render a shadow migration hook ahead of the migration hook ([#3495](https://github.com/corekraft/kore/issues/3495)) ([be7b2f1](https://github.com/corekraft/kore/commit/be7b2f184db186ac3ba2da628f27df4d3c4dd9bd))
* **harness:** add --repo to review post for an app pull request ([#3603](https://github.com/corekraft/kore/issues/3603)) ([5412fad](https://github.com/corekraft/kore/commit/5412fadc31d2dbdc7e664b54da27dbbfc8583229))
* **harness:** add --repo to review run for an app pull request ([#3601](https://github.com/corekraft/kore/issues/3601)) ([b36a58a](https://github.com/corekraft/kore/commit/b36a58a2e2657fd3ec34f1db46d8a59aadce6913)), closes [#3579](https://github.com/corekraft/kore/issues/3579)
* **harness:** add --repo to the queue merge dry-run plan ([#3599](https://github.com/corekraft/kore/issues/3599)) ([4ae3f92](https://github.com/corekraft/kore/commit/4ae3f92bb9d4bf997bf79fba2e3a641bc891cd3d))
* **harness:** add the repository setting to the runtime ([#3590](https://github.com/corekraft/kore/issues/3590)) ([09c0ff5](https://github.com/corekraft/kore/commit/09c0ff5567e32ca9bc9460bd93cc63674e076e39))
* **harness:** check specs, plans and briefs against asd-ste100 (ADR 0225) ([#3476](https://github.com/corekraft/kore/issues/3476)) ([06b1111](https://github.com/corekraft/kore/commit/06b1111d686dbcb1a82e959a801cde43493c9b35))
* **harness:** hold money briefs with the owner behind the advisor routes ([#3633](https://github.com/corekraft/kore/issues/3633)) ([f652f0c](https://github.com/corekraft/kore/commit/f652f0c03d52e733d0f5ddabd82c4530ae1f5dd2))
* **harness:** let the judge commands resolve a named repository and its mode ([#3596](https://github.com/corekraft/kore/issues/3596)) ([b4c65cf](https://github.com/corekraft/kore/commit/b4c65cfab6b172ecf36bd57af35efb2d40b42065))
* **harness:** list open owner items without a decision page in the scorecard ([#3647](https://github.com/corekraft/kore/issues/3647)) ([8770034](https://github.com/corekraft/kore/commit/877003449104ef7e1a789be231505cf435961a77))
* **harness:** mint the judge and reviewer tokens for undercurrent too ([#3641](https://github.com/corekraft/kore/issues/3641)) ([afdfe9d](https://github.com/corekraft/kore/commit/afdfe9de642cc138ace0f5c49aa1fb1d60c6a893))
* **harness:** pass one throwaway admin password to both offline renders of a comparison ([#3656](https://github.com/corekraft/kore/issues/3656)) ([3227241](https://github.com/corekraft/kore/commit/322724140ac868f7632262ed6e68b4172a1f4d4c))
* **harness:** register the decision-page role as a delivery role ([#3653](https://github.com/corekraft/kore/issues/3653)) ([5d3fca2](https://github.com/corekraft/kore/commit/5d3fca2652f35c7cc842950f69a208197c9cf497))
* **harness:** render owner decision pages from JSON through one escaping template ([#3636](https://github.com/corekraft/kore/issues/3636)) ([c77cf8f](https://github.com/corekraft/kore/commit/c77cf8fffe2b1df9ef933ba29438c03fd686cd6e))
* **harness:** report and gate the owner decision page (ADR 0223) ([#3750](https://github.com/corekraft/kore/issues/3750)) ([576e4b0](https://github.com/corekraft/kore/commit/576e4b0f2c14839a1f2a54effc683b87f2c7cd6b))
* **harness:** write a refuted verdict's ConfigMap manifest to git, never a cluster ([#3477](https://github.com/corekraft/kore/issues/3477)) ([35c6550](https://github.com/corekraft/kore/commit/35c65502a4990cb1c7bf1a19270883893530468f))
* **host:** install the agent pane wrapper the kernel reboot playbook calls ([#3626](https://github.com/corekraft/kore/issues/3626)) ([f9b4846](https://github.com/corekraft/kore/commit/f9b484629b18ccdceedf2c7428e28f01b3a52edb))
* **images:** carry the legacy and referrers artifact tags in the registry copy ([#3493](https://github.com/corekraft/kore/issues/3493)) ([42322de](https://github.com/corekraft/kore/commit/42322dedd9197c811ad1e20fb241ee697e48b50c))
* **images:** read the vps plaintext-scan flag and scan candidates when it is on ([#3627](https://github.com/corekraft/kore/issues/3627)) ([28d8ffb](https://github.com/corekraft/kore/commit/28d8ffb4f638467e0c4ea6d6e930e2258fdb9a0e))
* **judge:** add --repo to judge approve ([#3608](https://github.com/corekraft/kore/issues/3608)) ([799ef51](https://github.com/corekraft/kore/commit/799ef51512c2f8543c9c10c54b4b47f6ab8f58f7))
* **judge:** add --repo to judge merge ([#3610](https://github.com/corekraft/kore/issues/3610)) ([ed4e21d](https://github.com/corekraft/kore/commit/ed4e21d206ec6680b9656b5a8126fc89510c2db1))
* **judge:** add --repo to judge precheck ([#3602](https://github.com/corekraft/kore/issues/3602)) ([97357c1](https://github.com/corekraft/kore/commit/97357c152e849f7cbf65eaf43abc4cef8159dd53))
* **judge:** add --repo to judge send-back, diff and declaration ([#3628](https://github.com/corekraft/kore/issues/3628)) ([361fdab](https://github.com/corekraft/kore/commit/361fdabc14cb2ad52718e63f21d07f2c5793aa73))
* **judge:** add an app flag to the checked precheck and its writes ([#3600](https://github.com/corekraft/kore/issues/3600)) ([e2b02f7](https://github.com/corekraft/kore/commit/e2b02f7130d47e53f9a359740c1f35e2e320d797)), closes [#3574](https://github.com/corekraft/kore/issues/3574)
* **judge:** add an app mode to the precheck read ([#3598](https://github.com/corekraft/kore/issues/3598)) ([5663451](https://github.com/corekraft/kore/commit/566345124173513be196318f76bc613eec6c7693))
* **judge:** gather app checks and the full.yml rule ([#3597](https://github.com/corekraft/kore/issues/3597)) ([b6c3c4f](https://github.com/corekraft/kore/commit/b6c3c4f86012151a4f0e1d55ff43538448ff076b))
* **judge:** match none only for a fix that closes a bug issue ([#3625](https://github.com/corekraft/kore/issues/3625)) ([5b5e58e](https://github.com/corekraft/kore/commit/5b5e58e5b2de5a009bef654085a7db4c575ae4f1))
* **judge:** skip the scan item when a repository has no scan check ([#3594](https://github.com/corekraft/kore/issues/3594)) ([a1e0e35](https://github.com/corekraft/kore/commit/a1e0e35f9aba2caf7784679eb6c06c80fa215fcf)), closes [#3572](https://github.com/corekraft/kore/issues/3572)
* **name-serving:** refuse a vps external gateway whose host addresses are unpublished ([#3484](https://github.com/corekraft/kore/issues/3484)) ([03d549c](https://github.com/corekraft/kore/commit/03d549ccc90d57bb8709c5f2683287c027326d5a))
* **platform-dns:** refuse a vps render without the host-address ConfigMap ([#3482](https://github.com/corekraft/kore/issues/3482)) ([3256a7f](https://github.com/corekraft/kore/commit/3256a7f3adc8b5016795a3e579cf091315509ce3))
* **platform:** add the dump service beside the backup role behind database-backups ([#3758](https://github.com/corekraft/kore/issues/3758)) ([30fed40](https://github.com/corekraft/kore/commit/30fed40c50f7a971adf4924f8ede06958ab46ab0)), closes [#2715](https://github.com/corekraft/kore/issues/2715)
* **platform:** declare a backup role behind database-backups in the PostgreSQL composition ([#3568](https://github.com/corekraft/kore/issues/3568)) ([ff55d43](https://github.com/corekraft/kore/commit/ff55d43358b7d8869e30ac80d28340a891327af0))
* **platform:** gate platform up behind the rollout backup check ([#3620](https://github.com/corekraft/kore/issues/3620)) ([146f994](https://github.com/corekraft/kore/commit/146f994c73295c94b2e41788203ed4fa5d3d6ca4))
* **platform:** pass a throwaway grafana password to the offline render ([#3614](https://github.com/corekraft/kore/issues/3614)) ([1c295fe](https://github.com/corekraft/kore/commit/1c295fe2f0ab1fbb0d260edec67a9bfd72531d68))
* **platform:** render the backup copy stub in platform-config behind database-backups ([#3616](https://github.com/corekraft/kore/issues/3616)) ([3c0c3e8](https://github.com/corekraft/kore/commit/3c0c3e89385e7aa661ef663f70949e6ae701c595))
* **platform:** render the daily backup CronJob in platform-config behind database-backups ([#3654](https://github.com/corekraft/kore/issues/3654)) ([3782623](https://github.com/corekraft/kore/commit/3782623f20b20afabfaf5c9743904b0045016dfd))
* **platform:** sync the window verdicts into observability behind a windowVerdicts value ([#3565](https://github.com/corekraft/kore/issues/3565)) ([c947eeb](https://github.com/corekraft/kore/commit/c947eeb01f436f3674eac8d44282a847f3778e86))
* **portal:** declare the backup job's CPU and memory requests in the platform-config values ([#3609](https://github.com/corekraft/kore/issues/3609)) ([8859573](https://github.com/corekraft/kore/commit/8859573eb3b850ed47e6828643226dda0042fa3e)), closes [#3431](https://github.com/corekraft/kore/issues/3431)
* **queue:** land an app pull request through judge merge with --repo ([#3629](https://github.com/corekraft/kore/issues/3629)) ([07d9f09](https://github.com/corekraft/kore/commit/07d9f0911adc177dcd09456ad3a167e2823eb42f))
* **secrets:** pass dynamicDdlCredential behind dynamic-ddl-credential ([#3442](https://github.com/corekraft/kore/issues/3442)) ([a1e8fa1](https://github.com/corekraft/kore/commit/a1e8fa1ae112c750458a9ac6b46a0080e21db882))


### Bug fixes

* **config:** read exemption lists in block style as well as flow style ([#3771](https://github.com/corekraft/kore/issues/3771)) ([aab93fe](https://github.com/corekraft/kore/commit/aab93fe9de3d3f35fdd10a4e014bbd8ec61c2180))
* **harness:** close the money-screen gaps before an advisor route ([#3657](https://github.com/corekraft/kore/issues/3657)) ([8da030b](https://github.com/corekraft/kore/commit/8da030b4343108078f5f5c253a32dcc6c1380951))
* **harness:** name the fix in the unreadable decision page warning ([#3776](https://github.com/corekraft/kore/issues/3776)) ([63f246b](https://github.com/corekraft/kore/commit/63f246b022d9094c372d12fbf22ebe8cffa12655))
* **harness:** name the origin in the review post repo spec's targets ([#3613](https://github.com/corekraft/kore/issues/3613)) ([802bca3](https://github.com/corekraft/kore/commit/802bca33b0c90afa75bfc9290ccefa61f4722139))
* **harness:** refuse an on: value the signer guard cannot read whole ([#3489](https://github.com/corekraft/kore/issues/3489)) ([78bbcf2](https://github.com/corekraft/kore/commit/78bbcf212c62e8920592397c899fb7da8ba9f415))
* **harness:** register the ste domain in the barrel rule ([#3564](https://github.com/corekraft/kore/issues/3564)) ([5b3a291](https://github.com/corekraft/kore/commit/5b3a291062925f69b4a676e4fe778c96b0c7fb4e))


### Documentation

* add the canonical references plan and use canonical names now ([#3752](https://github.com/corekraft/kore/issues/3752)) ([fc5b29a](https://github.com/corekraft/kore/commit/fc5b29a82aee3293fdc6607dfac7a6116782c6f3))
* **adr:** require finished research on owner decision pages (ADR 0229) ([#3618](https://github.com/corekraft/kore/issues/3618)) ([a797d22](https://github.com/corekraft/kore/commit/a797d224e5d37571e65d97b70838ac9652bfe1b7))
* **agents:** refer to things by name, not number ([#3643](https://github.com/corekraft/kore/issues/3643)) ([119aacb](https://github.com/corekraft/kore/commit/119aacba542ea77cc3d767d35ff943e4a882790b))
* **host-node:** accept adrs 0151 and 0152 and record their capabilities ([#3487](https://github.com/corekraft/kore/issues/3487)) ([a0291b5](https://github.com/corekraft/kore/commit/a0291b547a2167b5b551c1a75a062673de96aed9))
* **plans:** add plan 21, undercurrent as the canary tenant ([#3480](https://github.com/corekraft/kore/issues/3480)) ([24c290a](https://github.com/corekraft/kore/commit/24c290aeaa09f806a55ebadf40934e093e02d381))
* record the app repository judge route as an ADR ([#3751](https://github.com/corekraft/kore/issues/3751)) ([3d16534](https://github.com/corekraft/kore/commit/3d16534cf27d458b0cdd3170a70c8e3924352b84))

## [0.50.0](https://github.com/corekraft/kore/compare/v0.49.0...v0.50.0) (2026-12-06)


### Features

* **agents:** run flow scorecard weekly on kore-agents behind kore-scorecard-timer ([#3382](https://github.com/corekraft/kore/issues/3382)) ([d976190](https://github.com/corekraft/kore/commit/d976190b964a1b6d1d9bb0b82043f645e4a0f4a1))
* **backup:** add the restorable rule and its unit and integration specs ([#3432](https://github.com/corekraft/kore/issues/3432)) ([bdcf4c0](https://github.com/corekraft/kore/commit/bdcf4c02f253afa060d2ceb0c2ea6c655e901132))
* **catalog-engine:** load the event push scrape job and reload prometheus behind event-push-target ([#3441](https://github.com/corekraft/kore/issues/3441)) ([a72d30a](https://github.com/corekraft/kore/commit/a72d30a7abbf683f46a65bcbec749bbe91cdb362)), closes [#3423](https://github.com/corekraft/kore/issues/3423) [#3440](https://github.com/corekraft/kore/issues/3440)
* **cli:** refuse a vps node port the host port table does not publish ([#3213](https://github.com/corekraft/kore/issues/3213)) ([e030a4e](https://github.com/corekraft/kore/commit/e030a4e117c09fb8df4766119e4371eaea46be73))
* **data-services:** leave the DDL password out while dynamic-ddl-credential is on ([#3429](https://github.com/corekraft/kore/issues/3429)) ([60d9420](https://github.com/corekraft/kore/commit/60d9420eb54cbeea1ddbc86edf3619322691a7da))
* **decision:** count an unreadable challenger verdict as doubt behind decision-unreadable-verdict ([#3391](https://github.com/corekraft/kore/issues/3391)) ([b5cf7ba](https://github.com/corekraft/kore/commit/b5cf7ba6bbc664cff51de539ffcb887cb6d59918))
* **decision:** keep only money with the owner (ADR 0222) ([#3444](https://github.com/corekraft/kore/issues/3444)) ([9d10785](https://github.com/corekraft/kore/commit/9d107858bae2b0e0c0df9fca24b55fadba721ad7))
* **flag:** write a window verdict ConfigMap through a client behind its flag ([#3448](https://github.com/corekraft/kore/issues/3448)) ([ae40e35](https://github.com/corekraft/kore/commit/ae40e35ac10b39fad5c0f5acee44552713f9bfa1))
* **harness:** archive old stage-ledger tool events reversibly ([#3375](https://github.com/corekraft/kore/issues/3375)) ([#3384](https://github.com/corekraft/kore/issues/3384)) ([928eb36](https://github.com/corekraft/kore/commit/928eb36def2edc49104578fab2a24c8f955bf63e))
* **harness:** declare safety pattern none for a fix no pattern fits ([#3463](https://github.com/corekraft/kore/issues/3463)) ([e95b63e](https://github.com/corekraft/kore/commit/e95b63e72866552e0744a0cbb010d26dc79132eb))
* **harness:** gate the critical-path lane order behind lane-critical-path-order ([#3380](https://github.com/corekraft/kore/issues/3380)) ([b516016](https://github.com/corekraft/kore/commit/b5160167abb4da6645d36bd5c9a68054b5e09c97))
* **harness:** leave out the fields two renders of main vary in from the flag-off rehearsal ([#3405](https://github.com/corekraft/kore/issues/3405)) ([56d4000](https://github.com/corekraft/kore/commit/56d4000864d9cecbd37cea5aca1ae88f3e7892e5))
* **harness:** measure the audit window of the three loop rules ([#3394](https://github.com/corekraft/kore/issues/3394)) ([badc40d](https://github.com/corekraft/kore/commit/badc40ded7a7d592b30b0e9627c5fe5609a422dd))
* **harness:** read markers from known accounts ([#3399](https://github.com/corekraft/kore/issues/3399)) ([78ade17](https://github.com/corekraft/kore/commit/78ade17bbeed11144bd92900926b2d71499c1669))
* **hosts:** set the vps maintenance window to every Sunday 03:00 UTC, confirmed ([#3430](https://github.com/corekraft/kore/issues/3430)) ([663c87f](https://github.com/corekraft/kore/commit/663c87f2b930ddf7dcfc0724861011b5648e9a8e))
* **platform:** call the destroy backup gate before the teardown ([#3435](https://github.com/corekraft/kore/issues/3435)) ([7067c3e](https://github.com/corekraft/kore/commit/7067c3e4366fe8e65451d9c396409548909ce9d9))
* **platform:** call the recover backup gate before platform up touches the cluster ([#3447](https://github.com/corekraft/kore/issues/3447)) ([df28a21](https://github.com/corekraft/kore/commit/df28a214134acab6967e449394207b6857463d9f))
* **platform:** hand the backup job's inputs to platform-config ([#3434](https://github.com/corekraft/kore/issues/3434)) ([44e96d9](https://github.com/corekraft/kore/commit/44e96d9b7facf3620956685b619ef8849aa0eff0))
* **secrets:** stub the backup copy contract behind database-backups ([#3466](https://github.com/corekraft/kore/issues/3466)) ([05cd37f](https://github.com/corekraft/kore/commit/05cd37f4c9701cbf944deca4af8593aeadb1ea87)), closes [#3200](https://github.com/corekraft/kore/issues/3200)
* **telemetry:** render the push target scrape job behind event-push-target ([#3426](https://github.com/corekraft/kore/issues/3426)) ([6a4d11c](https://github.com/corekraft/kore/commit/6a4d11cc02e116c299b8e5aba8110fd227570878))


### Bug fixes

* **backstage:** bump cross-spawn and minimatch past their advisory fixes ([#3401](https://github.com/corekraft/kore/issues/3401)) ([770c434](https://github.com/corekraft/kore/commit/770c4349bb10eb2d9393db5838149bce798a49f7)), closes [#3400](https://github.com/corekraft/kore/issues/3400)
* **harness:** hold a plain paused decision in the inbox, as decision:paused is held ([#3385](https://github.com/corekraft/kore/issues/3385)) ([a5bdbd6](https://github.com/corekraft/kore/commit/a5bdbd6bd447e1d263009815769de52c01e3e6de)), closes [#3378](https://github.com/corekraft/kore/issues/3378)
* **harness:** record decision defaults with a source and label, and hold plain paused ([#3379](https://github.com/corekraft/kore/issues/3379)) ([c840338](https://github.com/corekraft/kore/commit/c840338523e8d4d28cae4f8e64ff35695424d490))


### Performance

* **harness:** batch the decision digest statuses and ladder items through GraphQL ([#3390](https://github.com/corekraft/kore/issues/3390)) ([988e38e](https://github.com/corekraft/kore/commit/988e38ec93d7cd24b3399cb985c4209c2b1cfbeb))
* **harness:** batch the open-issue graph read through paged GraphQL ([#3386](https://github.com/corekraft/kore/issues/3386)) ([e78c351](https://github.com/corekraft/kore/commit/e78c351a0b931fe80d5a19bad31f23dd4c66ff13))
* **harness:** read one ledger kind without validating the rest ([#3383](https://github.com/corekraft/kore/issues/3383)) ([43fb301](https://github.com/corekraft/kore/commit/43fb3015f6ae647a469ada8771c6be20283f4dd2))
* **harness:** stream retro-scan transcripts instead of loading them whole ([#3387](https://github.com/corekraft/kore/issues/3387)) ([f6ac03c](https://github.com/corekraft/kore/commit/f6ac03cd11f076d9b70345717176136b3db55ece))


### Refactoring

* **harness:** rename RoundPorts.supersededBy to supersededBriefs ([#3417](https://github.com/corekraft/kore/issues/3417)) ([4882d04](https://github.com/corekraft/kore/commit/4882d048c97414b1cff94ddb863862dc65afaeb0))


### Documentation

* **adr:** accept adrs 0219 and 0220 with the advisor's dated notes ([#3420](https://github.com/corekraft/kore/issues/3420)) ([a8aff3e](https://github.com/corekraft/kore/commit/a8aff3e7b5c087ada7615ee8f2c57887077af9df)), closes [#3268](https://github.com/corekraft/kore/issues/3268)
* **adr:** give every owner decision a self-contained page (ADR 0223) ([#3460](https://github.com/corekraft/kore/issues/3460)) ([3328f14](https://github.com/corekraft/kore/commit/3328f14c5d3571d89d3cbeb062ab48fd5732f416))
* **plans:** run plan 19 items in parallel and let the griller run on agent hosts ([#3421](https://github.com/corekraft/kore/issues/3421)) ([8d7fa66](https://github.com/corekraft/kore/commit/8d7fa663f923e976dcc68d3b669e140d7df3dcec))
* **secrets:** record the migration DDL credential contract ([#3222](https://github.com/corekraft/kore/issues/3222)) ([#3428](https://github.com/corekraft/kore/issues/3428)) ([6d9420e](https://github.com/corekraft/kore/commit/6d9420ef33afdc2cfeccce6b3c258a5dfdfc7a77))

## [0.49.0](https://github.com/corekraft/kore/compare/v0.48.0...v0.49.0) (2026-12-05)


### Features

* **agents:** gate the kore-delivery parent terminal behind kore-delivery-parent ([#3371](https://github.com/corekraft/kore/issues/3371)) ([8f96bdb](https://github.com/corekraft/kore/commit/8f96bdb21e12131bc35c817e1bbd1241035937ff))
* **harness:** pass the platform locks to the proof rehearsal's offline renders ([#3344](https://github.com/corekraft/kore/issues/3344)) ([b6a0e54](https://github.com/corekraft/kore/commit/b6a0e544cf2e5f43d7ffd8ef50f51479fbd3a199))
* **secrets:** declare dynamic-ddl-credential off and record ADR 0218 as proposed ([#3349](https://github.com/corekraft/kore/issues/3349)) ([76ced13](https://github.com/corekraft/kore/commit/76ced1366752ed5785a6e3736f77cbacfd0fba97))
* **telemetry:** stop prometheus loading the collector health rules while collector-health-alerts is on ([#3338](https://github.com/corekraft/kore/issues/3338)) ([bcef38e](https://github.com/corekraft/kore/commit/bcef38e7795f522206442537339a94e1a528e945))


### Bug fixes

* **harness:** fail the hostname claim check closed on a stale kore build ([#3343](https://github.com/corekraft/kore/issues/3343)) ([db34418](https://github.com/corekraft/kore/commit/db34418625daef2d61fcc21bf81560ca284d3cae))
* **harness:** have the live-proof pane prove and report, never record an outcome ([#3365](https://github.com/corekraft/kore/issues/3365)) ([9b87645](https://github.com/corekraft/kore/commit/9b8764516c85540be6c87111ff8e9f1b377ed7a4))
* **harness:** read the decision ledger's supersessions once per run ([#3367](https://github.com/corekraft/kore/issues/3367)) ([e6ea11c](https://github.com/corekraft/kore/commit/e6ea11c200e2ec3166c9f8c9c2e272ee9d17a8bb))
* **harness:** write the decision inbox as numbers when the rows cannot fit ([#3354](https://github.com/corekraft/kore/issues/3354)) ([8005eed](https://github.com/corekraft/kore/commit/8005eed567362431f9a05d7282eaa99ef4b1d551))
* **test:** remove the temp folders and servers test runs leave behind ([#3342](https://github.com/corekraft/kore/issues/3342)) ([fe785b7](https://github.com/corekraft/kore/commit/fe785b713dbe94ccc01c061f7940faa336c765b5))
* **triage:** route by the charter matcher when decision-charter-matcher is on ([#3364](https://github.com/corekraft/kore/issues/3364)) ([f75b08d](https://github.com/corekraft/kore/commit/f75b08d429b1b7c1a0c153789d3a17554289826a))


### Documentation

* **adr:** accept adrs 0216 and 0217, with the advisor's dated note on 0217 ([#3370](https://github.com/corekraft/kore/issues/3370)) ([c97b9f6](https://github.com/corekraft/kore/commit/c97b9f65bd099ac0f82517e9ad971569070a120a)), closes [#3268](https://github.com/corekraft/kore/issues/3268)

## [0.48.0](https://github.com/corekraft/kore/compare/v0.47.0...v0.48.0) (2026-12-04)


### Features

* **app-delivery:** pass each app's flag state file to its workload ([#3177](https://github.com/corekraft/kore/issues/3177)) ([7299a81](https://github.com/corekraft/kore/commit/7299a8199603344902bc7564ec3b8f4814f58dce))
* **decision:** match only charter hard limits behind decision-charter-matcher ([#3303](https://github.com/corekraft/kore/issues/3303)) ([1ce02f0](https://github.com/corekraft/kore/commit/1ce02f0addc49dd766ec16390fe880da11b928f1))
* **decision:** route a superseding brief by the latest verdict across its chain ([#3309](https://github.com/corekraft/kore/issues/3309)) ([b94819f](https://github.com/corekraft/kore/commit/b94819f86d88d4dd988ef45b2e6aefbdfcf33c41))
* **decision:** run the decision commands hourly behind decision-schedule ([#3301](https://github.com/corekraft/kore/issues/3301)) ([0595b1f](https://github.com/corekraft/kore/commit/0595b1f8b27c3eac9bb64bdb3dab6bf26922af93))
* **harness:** add panes stop and restart for the kernel reboot ([#3219](https://github.com/corekraft/kore/issues/3219)) ([c601c57](https://github.com/corekraft/kore/commit/c601c57746d9bab4150aa147a610f2b26d268c27))
* **harness:** add the weekly loop scorecard behind loop-scorecard ([#3300](https://github.com/corekraft/kore/issues/3300)) ([8e4a1ee](https://github.com/corekraft/kore/commit/8e4a1eeb7667c7067884a709f80c355af95fb669))
* **harness:** hold a charter file change for the owner behind loop-merge-charter-guard ([#3304](https://github.com/corekraft/kore/issues/3304)) ([054fdf2](https://github.com/corekraft/kore/commit/054fdf2bd48d9d82987011ee23e32d8db759adf2))
* **harness:** hold the lane picker to the factory budget behind lane-factory-budget ([#3308](https://github.com/corekraft/kore/issues/3308)) ([4a71993](https://github.com/corekraft/kore/commit/4a71993a4c14f40abcd1af3ee9f23b6d49451ca4))
* **harness:** let a triage session propose a missing shape or product label ([#3313](https://github.com/corekraft/kore/issues/3313)) ([5622bef](https://github.com/corekraft/kore/commit/5622befda5256e1240b520db9ebd4f8f696a3bfe))
* **harness:** merge a self-change only on a challenger's verdict from another model (ADR 0215) ([#3311](https://github.com/corekraft/kore/issues/3311)) ([351a713](https://github.com/corekraft/kore/commit/351a71344c22a340150dbfa59f38a16593340391))
* **harness:** prove waiting local flags on a schedule behind loop-live-proofs ([#3310](https://github.com/corekraft/kore/issues/3310)) ([ab211ef](https://github.com/corekraft/kore/commit/ab211ef8e70c89a3b9f573704ee34968ebecaa8c))
* **harness:** revert a goal-worsening self-change and enforce a clean guardrail ([#3314](https://github.com/corekraft/kore/issues/3314)) ([a6bc2bf](https://github.com/corekraft/kore/commit/a6bc2bfcc716734049a846c41e11cbbd8f833523))
* **harness:** stop defaults and loop activations on the owner's hold all ([#3294](https://github.com/corekraft/kore/issues/3294)) ([7c8b5c1](https://github.com/corekraft/kore/commit/7c8b5c1e6815df54ec0c8135b5d3a9fcf6afd112))
* **harness:** triage needs-triage issues hourly behind loop-triage ([#3306](https://github.com/corekraft/kore/issues/3306)) ([1527159](https://github.com/corekraft/kore/commit/1527159765f1c1a48456752d554110eb1199b704))
* **signals-alerts:** move the collector and disk rules to Grafana-managed rules ([#3298](https://github.com/corekraft/kore/issues/3298)) ([4b08faf](https://github.com/corekraft/kore/commit/4b08faf4e9f555bf4fda9ba005cc23bed40ba11f))
* **signals-alerts:** notify on a young verdict ConfigMap behind window-verdict-alerts ([#3326](https://github.com/corekraft/kore/issues/3326)) ([859d69c](https://github.com/corekraft/kore/commit/859d69c92ec1117435231182e1c4125dcd38d9a1))
* **signals-alerts:** render the shared push target and its event-age rule behind event-push-target ([#3332](https://github.com/corekraft/kore/issues/3332)) ([0132387](https://github.com/corekraft/kore/commit/0132387bb2096a2a3f2f42f988967011b409ca2c))


### Bug fixes

* **decision:** shorten the inbox row titles before the inbox refuses an oversized body ([#3262](https://github.com/corekraft/kore/issues/3262)) ([6d09174](https://github.com/corekraft/kore/commit/6d09174ecba3c425cb0cd07dff2c73f5e99b8830))
* **harness:** name the hostname claims by label in the judge spec ([#3316](https://github.com/corekraft/kore/issues/3316)) ([54c0d8b](https://github.com/corekraft/kore/commit/54c0d8b90b79f8ed75367da65e0befba78f251ec))
* **harness:** report argv for a finished terminal in the contract and the fake ([#3290](https://github.com/corekraft/kore/issues/3290)) ([5f0053f](https://github.com/corekraft/kore/commit/5f0053ffdab7fa1746f1a1d694d1a1d9111e5fa7))
* **nightly:** deliver the scratch overlay's services into the committed local environment ([#3230](https://github.com/corekraft/kore/issues/3230)) ([0c29b7e](https://github.com/corekraft/kore/commit/0c29b7e1c0d804b7e87ad4d5c1b422f60e79bf2a)), closes [#3214](https://github.com/corekraft/kore/issues/3214)
* **nightly:** give the route link a routable address and no default route, as on kore-agents ([#3261](https://github.com/corekraft/kore/issues/3261)) ([e8d0b8b](https://github.com/corekraft/kore/commit/e8d0b8b4eafc2c20d929e1997e038782062ee934)), closes [#3214](https://github.com/corekraft/kore/issues/3214)
* **nightly:** keep the DNS route link name within the kernel's 15-character limit ([#3252](https://github.com/corekraft/kore/issues/3252)) ([0acda7e](https://github.com/corekraft/kore/commit/0acda7edb70fa816752b5419224f9747ea5ab8ed)), closes [#3214](https://github.com/corekraft/kore/issues/3214)
* **nightly:** route the platform DNS zone to the cluster on a Linux runner ([#3242](https://github.com/corekraft/kore/issues/3242)) ([f7416ee](https://github.com/corekraft/kore/commit/f7416ee1e2ce9e2dde044806d65077a30e85c1e9)), closes [#3214](https://github.com/corekraft/kore/issues/3214)
* **nightly:** validate the scratch overlay as local and pass the platform locks to local up ([#3215](https://github.com/corekraft/kore/issues/3215)) ([a886054](https://github.com/corekraft/kore/commit/a8860543a34e0d08d55c2b9cf95bed146326b1e3)), closes [#3214](https://github.com/corekraft/kore/issues/3214)


### Documentation

* **adr:** propose adr 0215, the delivery loop improves itself inside an owner charter ([#3267](https://github.com/corekraft/kore/issues/3267)) ([6fe3077](https://github.com/corekraft/kore/commit/6fe3077d8a920460eea672fe12f150d9b767f903))
* **plan:** drop the plan 19 items that closed after the re-derive ([#3249](https://github.com/corekraft/kore/issues/3249)) ([508a21c](https://github.com/corekraft/kore/commit/508a21c6c02e85be2a196ae3ba1e352e250da8a8))
* **plan:** recompute the plan 19 queues on 2026-12-04 ([#3323](https://github.com/corekraft/kore/issues/3323)) ([f0955f6](https://github.com/corekraft/kore/commit/f0955f6d86901ba1af79070fd9467617c5796199))
* **signals-alerts:** decide notify-only alerts from events that are not series ([#3241](https://github.com/corekraft/kore/issues/3241)) ([623298f](https://github.com/corekraft/kore/commit/623298f5eec5d377628ccaf3da9ce4019dc5f421)), closes [#2544](https://github.com/corekraft/kore/issues/2544)
* **signals-alerts:** record the Grafana route for the platform alert rules ([#3235](https://github.com/corekraft/kore/issues/3235)) ([f2e0f05](https://github.com/corekraft/kore/commit/f2e0f05e8f5fa0ee6947603a1d9e194e6237f69b))

## [0.47.0](https://github.com/corekraft/kore/compare/v0.46.0...v0.47.0) (2026-12-03)


### Features

* **backup:** add the backup contract's records, stubs and refusals ([#3196](https://github.com/corekraft/kore/issues/3196)) ([cb17acd](https://github.com/corekraft/kore/commit/cb17acd0720f6290f71cda0598b5ad115eabab81))
* **backup:** copy the stage ledger encrypted and append-only behind database-backups ([#3191](https://github.com/corekraft/kore/issues/3191)) ([9384b83](https://github.com/corekraft/kore/commit/9384b83632091a0aa5f16e64ec0356b95d17e714))
* **golden-path:** add the backup PreSync hook ahead of the migration ([#3204](https://github.com/corekraft/kore/issues/3204)) ([890b3dd](https://github.com/corekraft/kore/commit/890b3dd1f95e98a5be955a81a905e0f0a4eafa02))
* **harness:** activate proof-provenance in local ([#3180](https://github.com/corekraft/kore/issues/3180)) ([fe00b82](https://github.com/corekraft/kore/commit/fe00b821914215b810dbba698f00f2b0c48b2baf))
* **harness:** copy the stage ledger daily behind database-backups ([#3189](https://github.com/corekraft/kore/issues/3189)) ([929cce2](https://github.com/corekraft/kore/commit/929cce2af8bbaa5749dd6ec5ba72c7c8671044fd))
* **host:** add the kernel reboot playbook behind an off flag ([#3218](https://github.com/corekraft/kore/issues/3218)) ([da0f2cc](https://github.com/corekraft/kore/commit/da0f2cc945f12655ff6629282e545e61c73cca66))
* **platform-config:** add the backup job values behind the backup flags ([#3198](https://github.com/corekraft/kore/issues/3198)) ([59cb03f](https://github.com/corekraft/kore/commit/59cb03fb8a96cc73399e9ab136a4d29c64e5497d))
* **platform:** count a cronjob's pods in the platform reserve ([#3188](https://github.com/corekraft/kore/issues/3188)) ([5befea2](https://github.com/corekraft/kore/commit/5befea214d908973f20754077d374a7961f4fdc6))
* **platform:** gate a database or OpenBao rollout behind a restorable backup ([#3205](https://github.com/corekraft/kore/issues/3205)) ([7a41ff2](https://github.com/corekraft/kore/commit/7a41ff2b6e19c7e5ae7e65a2c68f8cac19ff6081))
* **platform:** read each hostname's certificate and DNS facts ([#3208](https://github.com/corekraft/kore/issues/3208)) ([4301a13](https://github.com/corekraft/kore/commit/4301a139174920525b21a0dccc1316d8249c926d)), closes [#2708](https://github.com/corekraft/kore/issues/2708)


### Bug fixes

* **guard:** remove the role-read-only row now the heredoc refusal has its own id ([#3181](https://github.com/corekraft/kore/issues/3181)) ([9961093](https://github.com/corekraft/kore/commit/9961093b4f1e82426609c2e491e58de15cc9d423)), closes [#2916](https://github.com/corekraft/kore/issues/2916)


### Documentation

* **context-map:** carve gateway templates out of platform-config ([#3209](https://github.com/corekraft/kore/issues/3209)) ([c4789a1](https://github.com/corekraft/kore/commit/c4789a16838afa5960cab0a760637c011d9c4071))
* **context-map:** carve hostname tests out of admission policy ([#3210](https://github.com/corekraft/kore/issues/3210)) ([c1ee108](https://github.com/corekraft/kore/commit/c1ee108cd0f445b06f998334ec16dc53f33fdd42)), closes [#2740](https://github.com/corekraft/kore/issues/2740)
* **context-map:** carve readiness-gateway out of catalog engine ([#3211](https://github.com/corekraft/kore/issues/3211)) ([7f19072](https://github.com/corekraft/kore/commit/7f1907279c0117f4251edca71bf6d3e42457c175))

## [0.46.0](https://github.com/corekraft/kore/compare/v0.45.0...v0.46.0) (2026-12-03)


### Features

* **app-release:** render a preview app release into its suborg preview namespace ([#3165](https://github.com/corekraft/kore/issues/3165)) ([a1c8695](https://github.com/corekraft/kore/commit/a1c869555fa3c7dce5c7aa5adeeed04b8d8d6f64))
* **certificates:** leave sandbox suborgs out of the acme-dns01 wildcard list ([#3173](https://github.com/corekraft/kore/issues/3173)) ([b431a69](https://github.com/corekraft/kore/commit/b431a6927f0b7280c552fbf4d50745eaaaec37e0))
* **guard:** enforce unquoted-heredoc-tag and emit it from the heredoc refusal ([#3151](https://github.com/corekraft/kore/issues/3151)) ([4800bdd](https://github.com/corekraft/kore/commit/4800bddebe695b682f37f94acf89109835be1094)), closes [#2780](https://github.com/corekraft/kore/issues/2780)
* **harness:** map a kore-vps proof to its overlay by kubeContext ([#3176](https://github.com/corekraft/kore/issues/3176)) ([c967e7e](https://github.com/corekraft/kore/commit/c967e7e73e5b8c4c6f0419c5649a886050d5f121)), closes [#1989](https://github.com/corekraft/kore/issues/1989) [#3159](https://github.com/corekraft/kore/issues/3159)
* **suborg-tenancy:** compose the suborg preview namespace behind its flag ([#3166](https://github.com/corekraft/kore/issues/3166)) ([3eff53b](https://github.com/corekraft/kore/commit/3eff53bfc4e32716f14bf33f716f72158aa28b6f))
* **suborg-tenancy:** issue a sandbox suborg's internal certificate from the in-cluster CA ([#3163](https://github.com/corekraft/kore/issues/3163)) ([f01da73](https://github.com/corekraft/kore/commit/f01da7328f2c996d90d3f8adc94022e8f6e5668a))


### Documentation

* **plan:** record plan 20 progress and add the live-run strip as its last item ([#3152](https://github.com/corekraft/kore/issues/3152)) ([803c15b](https://github.com/corekraft/kore/commit/803c15bb77f2618380d12a0f544a76dd80c190e1))

## [0.45.0](https://github.com/corekraft/kore/compare/v0.44.0...v0.45.0) (2026-12-03)


### Features

* **backup:** restore a database from the target on the controller ([#2150](https://github.com/corekraft/kore/issues/2150)) ([2ca98a9](https://github.com/corekraft/kore/commit/2ca98a9c0b58e45f2536a5cac8fded73446f85d5))
* **flags:** activate data-plane metrics, scrape bypass and sync window in local ([#3120](https://github.com/corekraft/kore/issues/3120)) ([e236214](https://github.com/corekraft/kore/commit/e23621462e4f13e1b2623c5e09868dfe31565e17))
* **harness:** activate flag-activate-accepts-clearance in local ([#3117](https://github.com/corekraft/kore/issues/3117)) ([6828df3](https://github.com/corekraft/kore/commit/6828df3401b1d7d5c135e366b6825d6eac78fa69)), closes [#2022](https://github.com/corekraft/kore/issues/2022)
* **images:** copy the release records' digests from GHCR into the vps registry ([#2133](https://github.com/corekraft/kore/issues/2133)) ([d5bbae9](https://github.com/corekraft/kore/commit/d5bbae94d6afed21d5f1978fb380d5297e6a5beb))
* **name-serving:** refuse a sandbox suborg's claim outside its zone ([#3153](https://github.com/corekraft/kore/issues/3153)) ([30e4b1c](https://github.com/corekraft/kore/commit/30e4b1cebd7fc826bd0e2a5c0a5a82f1be91f56a))
* **observability:** record per-route agentgateway evidence from the pod scrape only ([#2151](https://github.com/corekraft/kore/issues/2151)) ([44a823e](https://github.com/corekraft/kore/commit/44a823e14b3211df50787e8d2fd5bbbeee374cb2))
* **outcome:** record a flag proof's build, wiring and path behind proof-provenance ([#2149](https://github.com/corekraft/kore/issues/2149)) ([d4e9100](https://github.com/corekraft/kore/commit/d4e910033d3ee81d0c27170e9c1457ad9a649131))
* **platform:** refuse an Argo CD rollback only once kore-config-delivery is installed ([#2140](https://github.com/corekraft/kore/issues/2140)) ([e08ab25](https://github.com/corekraft/kore/commit/e08ab25a27fc02b51fc63ddc329c499b97b9bb42))
* **suborgs:** add the sandbox attribute to the Organization API ([#3118](https://github.com/corekraft/kore/issues/3118)) ([9f907f2](https://github.com/corekraft/kore/commit/9f907f28b6a703e0f2792710424f1a925bae2260))
* **templates:** keep the golden-path BFF session in a shared PostgreSQL store ([#1965](https://github.com/corekraft/kore/issues/1965)) ([65513e2](https://github.com/corekraft/kore/commit/65513e269c8ead8445e3474202db93c52069aa90))


### Bug fixes

* **kore:** make the integration tier pass on main ([#3156](https://github.com/corekraft/kore/issues/3156)) ([343c43a](https://github.com/corekraft/kore/commit/343c43aa5e28ee1a20473d04a3606681dbb97c20))
* **session:** judge a waited pane stopped only when its turn or process has ended ([#3160](https://github.com/corekraft/kore/issues/3160)) ([a7bf6f3](https://github.com/corekraft/kore/commit/a7bf6f3ff16dfc8a258a85fbb637ec3d7534b46d))
* **session:** name the report path and seq floor when a session stops without a report ([#3121](https://github.com/corekraft/kore/issues/3121)) ([ef298ef](https://github.com/corekraft/kore/commit/ef298ef69d76f4cb94983a37f3eac2c35dc94033))


### Documentation

* **decisions:** propose how an app reads its own flag outcomes ([#2131](https://github.com/corekraft/kore/issues/2131)) ([9d71ac4](https://github.com/corekraft/kore/commit/9d71ac4d02f16b67536166dd623383181f083fca))
* **decisions:** revise AGENTS.md and ADRs 0109, 0120 and 0143 for the owner's delivery answers ([#2147](https://github.com/corekraft/kore/issues/2147)) ([5a2463e](https://github.com/corekraft/kore/commit/5a2463ee1eda97343670c503ec1a9691d706e218))
* **ideas:** record idea 0112, proof-order decisions reach the advisor ([#3155](https://github.com/corekraft/kore/issues/3155)) ([36e4348](https://github.com/corekraft/kore/commit/36e4348fdf6c44245ebf1e064c08122a3513a2bd))

## [0.44.0](https://github.com/corekraft/kore/compare/v0.43.0...v0.44.0) (2026-12-03)


### Features

* **alerts:** alert on a certificate within 21 days behind service-listener-sets ([#3116](https://github.com/corekraft/kore/issues/3116)) ([64121f1](https://github.com/corekraft/kore/commit/64121f15124f23598926379fa62ac93cce974a95)), closes [#2709](https://github.com/corekraft/kore/issues/2709)
* **chart:** render a claimed foreign name's certificate in the golden-path workload ([#3112](https://github.com/corekraft/kore/issues/3112)) ([c673a5a](https://github.com/corekraft/kore/commit/c673a5ae83e7a7a33d33a1e83e710eb8cb2574ef))
* **harness:** flag activate accepts a release gate clearance behind a flag ([#3080](https://github.com/corekraft/kore/issues/3080)) ([abeece9](https://github.com/corekraft/kore/commit/abeece98b2f2a9bc69d60d95c9f9c8983ef569ef)), closes [#2022](https://github.com/corekraft/kore/issues/2022)
* **harness:** prove a chart template change quiet by its helm renders ([#3087](https://github.com/corekraft/kore/issues/3087)) ([cd15d7a](https://github.com/corekraft/kore/commit/cd15d7a6f45f00b2117abfc1197096914ed8de45))
* **images:** gate the registry copy on registry-tailnet-forward explicitly ([#3106](https://github.com/corekraft/kore/issues/3106)) ([0a10a3b](https://github.com/corekraft/kore/commit/0a10a3b12991f4dab73fb6bb5d0076b768e5908a))
* **platform:** build, evaluate, sign and attest an app's images ([#2134](https://github.com/corekraft/kore/issues/2134)) ([821c6c0](https://github.com/corekraft/kore/commit/821c6c090e06283ab03f94e740e9799ee8875e86))
* run the comment check in the post-edit hook ([#3115](https://github.com/corekraft/kore/issues/3115)) ([8ab3180](https://github.com/corekraft/kore/commit/8ab3180828b9c02bf457101cf22b93318240807d))
* run the comment check in the pre-commit hook ([#3114](https://github.com/corekraft/kore/issues/3114)) ([7306823](https://github.com/corekraft/kore/commit/73068231d72538c35a3070e5de3398edbb12aaac))


### Bug fixes

* **harness:** install the dependencies a change touches in the evidence checkout ([#3097](https://github.com/corekraft/kore/issues/3097)) ([ea23f45](https://github.com/corekraft/kore/commit/ea23f45082276e7a323bf4f8f409edd65b705bac))
* **harness:** install the dependencies the PR touches in the merge-base checkout ([#3111](https://github.com/corekraft/kore/issues/3111)) ([45bb06b](https://github.com/corekraft/kore/commit/45bb06b7e3246ca4ebba5071b9da305ef5a1a377))
* **harness:** precheck matches feature-flagged to a flag read through its exported constant ([#3105](https://github.com/corekraft/kore/issues/3105)) ([cec4a23](https://github.com/corekraft/kore/commit/cec4a2358be9031598d2fe3c6730569c5440ffff))
* **harness:** precheck matches feature-flagged to code gated by a declared off flag ([#3102](https://github.com/corekraft/kore/issues/3102)) ([59c87e2](https://github.com/corekraft/kore/commit/59c87e28bd0767bedfb5b5ab160893164900b7c5))
* **harness:** read a too-large pr diff from local git and cap the evidence test list ([#3084](https://github.com/corekraft/kore/issues/3084)) ([6d5273b](https://github.com/corekraft/kore/commit/6d5273b4969172d330c7b4f6ad024f0289438a13))
* **harness:** rethrow identity comparer errors that are not expected verdicts ([#3098](https://github.com/corekraft/kore/issues/3098)) ([0a8d691](https://github.com/corekraft/kore/commit/0a8d691a9d7c7e80543c69b276aba6e830495bb9))


### Refactoring

* **golden-path:** move the workload certificate out of the ingress template ([#3095](https://github.com/corekraft/kore/issues/3095)) ([288b8de](https://github.com/corekraft/kore/commit/288b8de887504597dfb345a36e6301956f733404))
* remove every code and config comment and enforce lint:comments (plan 20) ([#3081](https://github.com/corekraft/kore/issues/3081)) ([d9531c4](https://github.com/corekraft/kore/commit/d9531c4cbaaa83a5d0cbfcbc9ded3f6078142bc6))


### Documentation

* **domains:** accept ADRs 0155 and 0171 and enter their capabilities ([#3033](https://github.com/corekraft/kore/issues/3033)) ([acf69f2](https://github.com/corekraft/kore/commit/acf69f224c93d2cb5cb7d16b23d410c1fb4a9006))
* state the no-comments rule in CONTRIBUTING.md ([#3071](https://github.com/corekraft/kore/issues/3071)) ([c3284b9](https://github.com/corekraft/kore/commit/c3284b925fb1dd9e13fecde5326025a21f9cdc1f))

## [0.43.0](https://github.com/corekraft/kore/compare/v0.42.0...v0.43.0) (2026-12-02)


### Features

* **chart:** mount the service's flags as a ConfigMap in the golden-path BFF ([#3085](https://github.com/corekraft/kore/issues/3085)) ([b007b7a](https://github.com/corekraft/kore/commit/b007b7a9b82dfd2d7d0171261f1f1f6400fe38e7))
* compare identity for kotlin, shell, hcl, and line-start formats ([#3006](https://github.com/corekraft/kore/issues/3006)) ([8647c94](https://github.com/corekraft/kore/commit/8647c943290b9a6b9deb024f4372bb26538ee885))
* **harness:** add --brief-file to session spawn for long briefs ([#3052](https://github.com/corekraft/kore/issues/3052)) ([8b2af59](https://github.com/corekraft/kore/commit/8b2af597d4264e195b6387bc07f9730a67a52de1))
* **harness:** brief a re-review with the last verdict and only the change since it ([#3024](https://github.com/corekraft/kore/issues/3024)) ([240f167](https://github.com/corekraft/kore/commit/240f167bf198892dac11fb05eb6a5486545d405a))
* **harness:** compare emitted typescript and javascript ([#2995](https://github.com/corekraft/kore/issues/2995)) ([a4077dc](https://github.com/corekraft/kore/commit/a4077dcd3e553ae4b63c5e550b33c156224635b0))
* **harness:** release an LLM size question behind a feature flag ([#3050](https://github.com/corekraft/kore/issues/3050)) ([ff42af3](https://github.com/corekraft/kore/commit/ff42af33ff08e63c8d5e9c1a40fcd85efd477c31))
* **harness:** turn review-delta on in local ([#3035](https://github.com/corekraft/kore/issues/3035)) ([9925606](https://github.com/corekraft/kore/commit/9925606f32f76a4e2c5abceec6f6687ef7535fb7))
* **judge:** lift the live run for a green identity check ([#2978](https://github.com/corekraft/kore/issues/2978)) ([36c07f5](https://github.com/corekraft/kore/commit/36c07f5ea7d724bfb05349e6e97d88ac91d9b11f))
* **tooling:** add fixture-tested comment strip script ([#3016](https://github.com/corekraft/kore/issues/3016)) ([45c92db](https://github.com/corekraft/kore/commit/45c92db5009c6fca51418f66d577aae6d8448053))
* **tooling:** add lint:comments audit task ([#3011](https://github.com/corekraft/kore/issues/3011)) ([036f803](https://github.com/corekraft/kore/commit/036f803f28f576b29a94120314e1dba2d5b16bc6))


### Bug fixes

* **harness:** ignore expression comments in script identity checks ([#3045](https://github.com/corekraft/kore/issues/3045)) ([b8e0583](https://github.com/corekraft/kore/commit/b8e05835570b8b7c81bb17d354d28b59ade5a99b))
* **harness:** pass long briefs to session spawn as a file in the orchestrator and decision answer ([#3069](https://github.com/corekraft/kore/issues/3069)) ([7727921](https://github.com/corekraft/kore/commit/77279214f21e3dc9bd5df56e1d64e5ecb9924c62))
* **harness:** prove identity for remaining comment strip cases ([#3077](https://github.com/corekraft/kore/issues/3077)) ([4d60948](https://github.com/corekraft/kore/commit/4d60948cf6ed4f8c266a5d4bd7fbae3585f746b3))
* **harness:** shorten the inbox two-way digest before refusing an oversized body ([#3013](https://github.com/corekraft/kore/issues/3013)) ([3e1cd80](https://github.com/corekraft/kore/commit/3e1cd80055397f28184910809c03ef825706230a))
* **harness:** stop counting an unrun named test as proof ([#3038](https://github.com/corekraft/kore/issues/3038)) ([bbd8003](https://github.com/corekraft/kore/commit/bbd8003770379e95968d02d280bd5653264e1fcd))
* **plan:** bring the ranking data in line with the ranking-file spec ([#3066](https://github.com/corekraft/kore/issues/3066)) ([16bcb03](https://github.com/corekraft/kore/commit/16bcb03b26a0163ef61454e97a26bf368773a7fc))
* **semgrep:** move nosemgrep exemptions into the kore-dynamic-regexp rule ([#2983](https://github.com/corekraft/kore/issues/2983)) ([3443a3e](https://github.com/corekraft/kore/commit/3443a3e14163996fa532628444602b5ef23eafec))


### Refactoring

* move oxlint disables into oxlintrc overrides ([#2977](https://github.com/corekraft/kore/issues/2977)) ([4e58ab0](https://github.com/corekraft/kore/commit/4e58ab09593c65f9566e7efcc8844d8ce1b990fa))


### Documentation

* accept adr 0154 and update its references ([#3023](https://github.com/corekraft/kore/issues/3023)) ([955cd74](https://github.com/corekraft/kore/commit/955cd7495d2a982b4d3e8d04a7b983a5d9788a9f))
* **adr:** accept ADRs 0169, 0170 and 0172 and enter their capabilities ([#3042](https://github.com/corekraft/kore/issues/3042)) ([be42dbf](https://github.com/corekraft/kore/commit/be42dbf16ac8bcb325867998fdeada3df6ab2beb))
* **data-protection:** restorable is job-attested, read from freshness and drills ([#3026](https://github.com/corekraft/kore/issues/3026)) ([86d163e](https://github.com/corekraft/kore/commit/86d163ec0d0e8dad0c0cdaf472fd74a9a02ab5de))
* **domains:** mark accepted ADRs as decided in charters and glossaries ([#3067](https://github.com/corekraft/kore/issues/3067)) ([245e67e](https://github.com/corekraft/kore/commit/245e67e04bcc0f9b738dd317d2ff9cfb7a640a91))
* **evidence:** accept ADRs 0148, 0149, 0173 and 0174 and enter their capabilities ([#3036](https://github.com/corekraft/kore/issues/3036)) ([c86a7cc](https://github.com/corekraft/kore/commit/c86a7cc86f4a10ee222c952a673237398d1941f0)), closes [#2559](https://github.com/corekraft/kore/issues/2559) [#2560](https://github.com/corekraft/kore/issues/2560)
* **ideas:** record idea 0109 for a judge that checks evidence is valid ([#3040](https://github.com/corekraft/kore/issues/3040)) ([b67a414](https://github.com/corekraft/kore/commit/b67a4142665cbb4f218b5ffc8e5b995a86af986b))
* **ideas:** record idea 0110 for adrs that invoke domain modeling ([#3054](https://github.com/corekraft/kore/issues/3054)) ([0609f72](https://github.com/corekraft/kore/commit/0609f72a7bf2ac532ca8ab4b408654fd2d013ccb))
* **ideas:** record idea 0111 for agent roles that use mattpocock skills ([#3057](https://github.com/corekraft/kore/issues/3057)) ([4f7aafc](https://github.com/corekraft/kore/commit/4f7aafc4b3220be3392565936749885bcb9824ed))
* **mesh-security:** record the agentgateway scrape bypass under ADR 0081 ([#3051](https://github.com/corekraft/kore/issues/3051)) ([7640bad](https://github.com/corekraft/kore/commit/7640baddda47f516aec52fc3b7f1e98d32384911))
* **name-serving:** accept ADRs 0133, 0134, 0136, 0159 and 0160 ([#3041](https://github.com/corekraft/kore/issues/3041)) ([9e55403](https://github.com/corekraft/kore/commit/9e55403de3a4c876aae78a9230f3173feee75463))
* **plan:** add backlog tiers 5 to 10 to plan 19, and [#2780](https://github.com/corekraft/kore/issues/2780), [#2916](https://github.com/corekraft/kore/issues/2916) and [#1240](https://github.com/corekraft/kore/issues/1240) to its tiers ([#3021](https://github.com/corekraft/kore/issues/3021)) ([4dc3eb3](https://github.com/corekraft/kore/commit/4dc3eb382553a58b4026eae1286962e1f7297c7b))
* **secrets:** decide who owns OpenBao's secret mount and auth (ADR 0207) ([#3062](https://github.com/corekraft/kore/issues/3062)) ([d001a8f](https://github.com/corekraft/kore/commit/d001a8f757fec6229c1419cb4331ce54f1863a58))
* **signals-alerts:** accept ADR 0182 and make its Prometheus consequence true of main ([#3083](https://github.com/corekraft/kore/issues/3083)) ([e320eda](https://github.com/corekraft/kore/commit/e320eda34253105356cb8ce8ac6d66463b015899))
* **suborgs:** accept ADR 0165 and decide the suborg layout capabilities ([#2946](https://github.com/corekraft/kore/issues/2946)) ([0b967fe](https://github.com/corekraft/kore/commit/0b967fecfb3a2131de69837f68c0b322aa3a4268))
* **writer:** name proof commands as mise tasks ([#3022](https://github.com/corekraft/kore/issues/3022)) ([483ea79](https://github.com/corekraft/kore/commit/483ea7979495fd6ef1bb31c6cb2b773204f38a74))

## [0.42.0](https://github.com/corekraft/kore/compare/v0.41.0...v0.42.0) (2026-12-02)


### Features

* add helm identity check ([#2994](https://github.com/corekraft/kore/issues/2994)) ([6183c6f](https://github.com/corekraft/kore/commit/6183c6f3d856cd117188c51cfb988e6df6cb237a))
* add yaml and json identity check ([#2982](https://github.com/corekraft/kore/issues/2982)) ([3639d2c](https://github.com/corekraft/kore/commit/3639d2c2f20af32bf50467934a3bb9facb1edfe0))
* **harness:** count ast-grep, semgrep config and added tool pins as tooling ([#2988](https://github.com/corekraft/kore/issues/2988)) ([3f4d9a8](https://github.com/corekraft/kore/commit/3f4d9a8849f4c9dfebc8b9f5e0cc364a1cf3062c))
* **harness:** decision ask takes a plain ticket with --issue ([#3007](https://github.com/corekraft/kore/issues/3007)) ([d036b64](https://github.com/corekraft/kore/commit/d036b64802886f0076a7ad0d2dc627d068a29aca))
* **harness:** review branches before opening pull requests ([#2996](https://github.com/corekraft/kore/issues/2996)) ([9c3f4c6](https://github.com/corekraft/kore/commit/9c3f4c6541b6976d332cf243d70c1a251921133d))
* **harness:** start the principles review at pr open behind review-at-open ([#3000](https://github.com/corekraft/kore/issues/3000)) ([5f43f42](https://github.com/corekraft/kore/commit/5f43f42301e8d544e9d1de1ec5fe4f45c7b1c24e))
* **harness:** turn poll-schedule on in local ([#3014](https://github.com/corekraft/kore/issues/3014)) ([4506db7](https://github.com/corekraft/kore/commit/4506db7197c4abb7a94eb9041e35bd635c79bf0a)), closes [#3010](https://github.com/corekraft/kore/issues/3010)
* **tooling:** add ast-grep comment rules for typescript and javascript ([#2986](https://github.com/corekraft/kore/issues/2986)) ([2806988](https://github.com/corekraft/kore/commit/280698807ab84d9e0fa752fd1131991955d5000f))
* **tooling:** add ast-grep kotlin, bash and hcl comment rules ([#2987](https://github.com/corekraft/kore/issues/2987)) ([6ad2966](https://github.com/corekraft/kore/commit/6ad2966fd4ae129fe9d81527ff2110fcb84549e3))
* **tooling:** add ast-grep yaml and json comment rules ([#2985](https://github.com/corekraft/kore/issues/2985)) ([c96e2a6](https://github.com/corekraft/kore/commit/c96e2a6c6571113455f71d48067a705928e94095))
* **tooling:** detect line-start comments ([#2990](https://github.com/corekraft/kore/issues/2990)) ([779a9b5](https://github.com/corekraft/kore/commit/779a9b51d7cd3a9a727c9a243def383394db54a3))


### Bug fixes

* **backstage:** bump tar to 8.0.2 past GHSA-7c32-79xj-j3jp ([#2976](https://github.com/corekraft/kore/issues/2976)) ([9805b32](https://github.com/corekraft/kore/commit/9805b322a33f192e32c804153824dd4948905916)), closes [#2936](https://github.com/corekraft/kore/issues/2936)
* **harness:** attach before and after sides for the versions catalog ([#2992](https://github.com/corekraft/kore/issues/2992)) ([ca3aeaf](https://github.com/corekraft/kore/commit/ca3aeaf4152b006badd9dc94ea179f341885539c))
* **harness:** give the judge token contents write so judge merge can land ([#3009](https://github.com/corekraft/kore/issues/3009)) ([e447ae2](https://github.com/corekraft/kore/commit/e447ae2ce6f4304cc50e24ea11c21ac3ef5ca664))
* **judge:** count an image's manifest and lockfile as no behaviour change ([#2941](https://github.com/corekraft/kore/issues/2941)) ([a66218a](https://github.com/corekraft/kore/commit/a66218a8ba325bad5181485a47469f5c470a5d00))
* **queue:** a failed full dispatch is reported on its pull request and the run goes on ([#2972](https://github.com/corekraft/kore/issues/2972)) ([1426e55](https://github.com/corekraft/kore/commit/1426e553f64fb3b54fbbcfd77ff75a5a75fe7e2b))
* **queue:** dispatch full for a pull request ready except coverage ([#2943](https://github.com/corekraft/kore/issues/2943)) ([76eb111](https://github.com/corekraft/kore/commit/76eb111f603d6bd3ec61581b2eecdcbfc9a927af))
* remove shellcheck disable and ts-expect-error suppressions ([#2980](https://github.com/corekraft/kore/issues/2980)) ([d1cc196](https://github.com/corekraft/kore/commit/d1cc196a880310e8cab4cc343d1123fc9030c562))
* tdd skill ([cd1e1a1](https://github.com/corekraft/kore/commit/cd1e1a173b72027308ccc65fd95b49791e81a6a3))


### Refactoring

* move action release tags into versions.yaml ([#2989](https://github.com/corekraft/kore/issues/2989)) ([b0992b2](https://github.com/corekraft/kore/commit/b0992b2d30780103f959fa2c2efa17c50aab187c))


### Documentation

* drop closed [#1171](https://github.com/corekraft/kore/issues/1171) from the product label exempt list ([#3005](https://github.com/corekraft/kore/issues/3005)) ([bea7b65](https://github.com/corekraft/kore/commit/bea7b65d2e45c73b72dd5f68c1e9d74f0d8efe48))
* **ideas:** record ideas 0091 and 0050 as retired with the orchestrator tick ([#2945](https://github.com/corekraft/kore/issues/2945)) ([741e34a](https://github.com/corekraft/kore/commit/741e34a9f03015001d5c4bbc4ea39227ea247266))
* **names-certificates:** accept ADRs 0132, 0135, 0157, 0158, 0161 to 0164 ([#2998](https://github.com/corekraft/kore/issues/2998)) ([ba78eb2](https://github.com/corekraft/kore/commit/ba78eb2643ae48cfa0f69bb2975f64aef064cd2d))
* record ADR 0204 and plan 20, code and config carry no comments ([#2973](https://github.com/corekraft/kore/issues/2973)) ([55d92fa](https://github.com/corekraft/kore/commit/55d92fa785e547b9fe3484e1895eb64cdc7782ae))
* record idea 0107 for a suborg mesh default-deny and queue [#2944](https://github.com/corekraft/kore/issues/2944) in tier 4 ([#3003](https://github.com/corekraft/kore/issues/3003)) ([ca81986](https://github.com/corekraft/kore/commit/ca81986784fed253f787d6546153b1f6a7287dd6))
* record the owner's acceptance of adrs 0150, 0153 and 0152's platform pod line ([#3002](https://github.com/corekraft/kore/issues/3002)) ([20cf867](https://github.com/corekraft/kore/commit/20cf86749881478599f38aab3cf8120bd1fdbcda))

## [0.41.0](https://github.com/corekraft/kore/compare/v0.40.0...v0.41.0) (2026-12-01)


### Features

* **decision:** inbox rows show the strongest counter-argument and who raised it ([#2907](https://github.com/corekraft/kore/issues/2907)) ([4ca6c07](https://github.com/corekraft/kore/commit/4ca6c075097fb55e0bacdca495d7b5cdcfd1d521))
* **guard:** register the unquoted heredoc tag refusal as an audit row ([#2931](https://github.com/corekraft/kore/issues/2931)) ([0d977f9](https://github.com/corekraft/kore/commit/0d977f92a851b2c4a4fcf2d936c6fef036311ac8)), closes [#2913](https://github.com/corekraft/kore/issues/2913) [#2676](https://github.com/corekraft/kore/issues/2676)
* **harness:** give the worktree prune a --json output ([#2912](https://github.com/corekraft/kore/issues/2912)) ([ad2717a](https://github.com/corekraft/kore/commit/ad2717a8a773b86e6f8374c236c0af51f92b542c)), closes [#2676](https://github.com/corekraft/kore/issues/2676)
* **harness:** let session prune take one named worktree ([#2923](https://github.com/corekraft/kore/issues/2923)) ([5bb1f2f](https://github.com/corekraft/kore/commit/5bb1f2fb3c1264f0712109e13bfcf56d4127bd1b)), closes [#2676](https://github.com/corekraft/kore/issues/2676)
* **harness:** let the worktree prune remove merged clean worktrees with --apply ([#2902](https://github.com/corekraft/kore/issues/2902)) ([bb9a0d2](https://github.com/corekraft/kore/commit/bb9a0d2bee410d9276168b5eece6ef3dbe441b8e))
* **harness:** record a pruned worktree's branch and HEAD sha before deleting it ([#2891](https://github.com/corekraft/kore/issues/2891)) ([4a96783](https://github.com/corekraft/kore/commit/4a96783ca18f97114afb1ebbf596354e47f1ec97))
* **queue:** run the full suites on a head before it lands ([#2871](https://github.com/corekraft/kore/issues/2871)) ([5afe6f2](https://github.com/corekraft/kore/commit/5afe6f2deb076422a6e9587f21b7e3f9ca8452cc))


### Bug fixes

* **backstage:** bump cross-spawn past GHSA-ghv9-86vm-4v8m ([#2906](https://github.com/corekraft/kore/issues/2906)) ([b391c28](https://github.com/corekraft/kore/commit/b391c28a8a98536a8ceb7ffc2b5350456e896829))
* **backstage:** bump glob to 14.0.6 past GHSA-qxr8-q827-836c ([#2897](https://github.com/corekraft/kore/issues/2897)) ([9990f69](https://github.com/corekraft/kore/commit/9990f6924538d94458a2745f45ebf659f2f1efc6))
* **backstage:** bump http-proxy-middleware, minimatch, node-forge and tar past their advisories ([#2937](https://github.com/corekraft/kore/issues/2937)) ([944a171](https://github.com/corekraft/kore/commit/944a1713fc6dae6312c00a7607aae95b15728ddb)), closes [#2936](https://github.com/corekraft/kore/issues/2936)
* **harness:** check each capability status against its evidence in kb-check ([#2282](https://github.com/corekraft/kore/issues/2282)) ([#2909](https://github.com/corekraft/kore/issues/2909)) ([40b85ed](https://github.com/corekraft/kore/commit/40b85ede46bfa606185314d14e959aa4270529aa))
* **harness:** free a session name whose start was lost, behind a flag ([#2910](https://github.com/corekraft/kore/issues/2910)) ([da28c60](https://github.com/corekraft/kore/commit/da28c60910d59cd6c745123096fd489216642360))
* **harness:** give the judge's shell the writer's checks instead of an allowlist ([#2900](https://github.com/corekraft/kore/issues/2900)) ([e3b828d](https://github.com/corekraft/kore/commit/e3b828d636372541635021b72601366322dfa56d))
* **harness:** let the judge write inside its worktree ([#2894](https://github.com/corekraft/kore/issues/2894)) ([9f400cb](https://github.com/corekraft/kore/commit/9f400cb724e98079943498428ee85c25fa2b1f4f))
* **harness:** stop refusing a writer's guard-file writes ([#2899](https://github.com/corekraft/kore/issues/2899)) ([bb96df5](https://github.com/corekraft/kore/commit/bb96df5fbfe4891f8e20d74709ddd397dba1f467)), closes [#2676](https://github.com/corekraft/kore/issues/2676) [#2853](https://github.com/corekraft/kore/issues/2853)
* **harness:** time out a session start that hc never settles ([#2889](https://github.com/corekraft/kore/issues/2889)) ([de18670](https://github.com/corekraft/kore/commit/de18670d1adad3bbc606032e8b25e5e7bb6b2506))
* **judge:** a flag turned on only in local is a dark launch, and one outside local goes to the owner ([#2939](https://github.com/corekraft/kore/issues/2939)) ([bdd7fa5](https://github.com/corekraft/kore/commit/bdd7fa52de99fe3d4ea577c5fee47a490c252c22))


### Refactoring

* **harness:** delete harness session close ([#2925](https://github.com/corekraft/kore/issues/2925)) ([40a2731](https://github.com/corekraft/kore/commit/40a273110a482f83444b05a8812a2513d420ad40))
* **harness:** delete the role-read-only write-refusal helpers left unused ([#2911](https://github.com/corekraft/kore/issues/2911)) ([00fe24f](https://github.com/corekraft/kore/commit/00fe24f917fe2fef37d4fe9a7ede9c9605ba7692)), closes [#2676](https://github.com/corekraft/kore/issues/2676)
* **harness:** end orchestrator sessions through hc, not session close ([#2676](https://github.com/corekraft/kore/issues/2676) S6) ([#2905](https://github.com/corekraft/kore/issues/2905)) ([8af0d64](https://github.com/corekraft/kore/commit/8af0d64d562bd3b58345488cd07572f39413dbf7))
* **harness:** end the review pane through hc, not session close ([#2676](https://github.com/corekraft/kore/issues/2676) S6) ([#2895](https://github.com/corekraft/kore/issues/2895)) ([cc0b4a1](https://github.com/corekraft/kore/commit/cc0b4a13cb40d40a788b90a1cf1884fa5be892b3))
* **harness:** move the fake-runner test helpers out of close-support ([#2903](https://github.com/corekraft/kore/issues/2903)) ([e248178](https://github.com/corekraft/kore/commit/e2481783dac76727168cfd4a5dc7b2ce09027924))
* **harness:** point live guidance at the prune command and hc kill/rm, not session close ([#2921](https://github.com/corekraft/kore/issues/2921)) ([3813476](https://github.com/corekraft/kore/commit/3813476d45786bd086385fef4caed937003bb138))


### Documentation

* **factory:** sync the glossary, capabilities and charter with the removed guard and session close ([#2927](https://github.com/corekraft/kore/issues/2927)) ([370d0e0](https://github.com/corekraft/kore/commit/370d0e065522044c26a2258695b9e8df40106180))
* **plans:** hold plan 18 and add plan 19, the capability tiers ([#2933](https://github.com/corekraft/kore/issues/2933)) ([030b0da](https://github.com/corekraft/kore/commit/030b0daf397620e5f03b0a588ae947712847d79e))

## [0.40.0](https://github.com/corekraft/kore/compare/v0.39.0...v0.40.0) (2026-12-01)


### Features

* **agents:** disallow Edit, Write and NotebookEdit in the read-only role definitions ([#2860](https://github.com/corekraft/kore/issues/2860)) ([535aeac](https://github.com/corekraft/kore/commit/535aeac6c7230b7e9d13f0b30082c018cc6df187)), closes [#2676](https://github.com/corekraft/kore/issues/2676)
* **decision:** gate the reading rules and the researcher on decision-free-text-readback ([#2259](https://github.com/corekraft/kore/issues/2259)) ([#2827](https://github.com/corekraft/kore/issues/2827)) ([1fb3aeb](https://github.com/corekraft/kore/commit/1fb3aebbce706c23ca4436926ff459d3501ccf87))
* **decision:** hold a stale brief out of the inbox until it is re-checked ([#2855](https://github.com/corekraft/kore/issues/2855)) ([2242b8d](https://github.com/corekraft/kore/commit/2242b8d6af809cf74e5beec8495123037de9da58))
* **decision:** record decision.superseded when a brief names the decision it replaces ([#2834](https://github.com/corekraft/kore/issues/2834)) ([a301f79](https://github.com/corekraft/kore/commit/a301f7988fc034f5a7d6523d5140121f75423512))
* **delivery:** fail an app candidate whose repository holds a plaintext or encrypted secret value ([#2873](https://github.com/corekraft/kore/issues/2873)) ([82b1016](https://github.com/corekraft/kore/commit/82b1016234da2d549bd2d98b465fca0234badd95))
* **harness:** add the session prune command, listing only, with --json ([#2878](https://github.com/corekraft/kore/issues/2878)) ([8a86ac4](https://github.com/corekraft/kore/commit/8a86ac47d14af4152ad080f4b832148cfb531005))
* **harness:** add the worktree.pruned ledger kind ([#2885](https://github.com/corekraft/kore/issues/2885)) ([018fe8b](https://github.com/corekraft/kore/commit/018fe8b4098877de9da56b904170c9cf5614dcd6)), closes [#2676](https://github.com/corekraft/kore/issues/2676)
* **harness:** count a finished hc terminal as closed in the flow report ([#2888](https://github.com/corekraft/kore/issues/2888)) ([7a894b5](https://github.com/corekraft/kore/commit/7a894b58ae706a8e1db2475901f21f7798ca4737))
* **harness:** keep a worktree whose hc terminal is live in the prune list ([#2865](https://github.com/corekraft/kore/issues/2865)) ([c37771c](https://github.com/corekraft/kore/commit/c37771cc06422b16f18b1a94378a59ebbdeae63c))
* **harness:** list merged agent worktrees a prune would remove, mutating nothing ([#2862](https://github.com/corekraft/kore/issues/2862)) ([fd61bcc](https://github.com/corekraft/kore/commit/fd61bcc85a7f8ef2fd60aaa7012b138629a200f0))
* **harness:** parse git worktree list --porcelain ([#2845](https://github.com/corekraft/kore/issues/2845)) ([e3cacb9](https://github.com/corekraft/kore/commit/e3cacb9b9165b8994c624e32d4f01277214da021))


### Bug fixes

* **decision:** name a brief's option by its letter in decision answer ([#2857](https://github.com/corekraft/kore/issues/2857)) ([2b02e3f](https://github.com/corekraft/kore/commit/2b02e3f05875a2676d0fad52904c4d9910e5dddd))
* **harness:** keep a merged worktree that holds an ignored file not on the deletable list ([#2884](https://github.com/corekraft/kore/issues/2884)) ([7dcd923](https://github.com/corekraft/kore/commit/7dcd9234170f040111f345602a88b2cf95f1c9c8))
* **harness:** stop refusing read-only role panes under role-read-only ([#2882](https://github.com/corekraft/kore/issues/2882)) ([9945b70](https://github.com/corekraft/kore/commit/9945b7061534d19d5669556b9c2ac45c8158d5f3))
* **harness:** treat a session as closed once its hc terminal is finished or gone ([#2881](https://github.com/corekraft/kore/issues/2881)) ([04d2b63](https://github.com/corekraft/kore/commit/04d2b633eded4dd1e76ccdf502cbc75616cb5b39))


### Refactoring

* **harness:** delete the read-only role shell guard modules ([#2886](https://github.com/corekraft/kore/issues/2886)) ([4fa90a3](https://github.com/corekraft/kore/commit/4fa90a3ea783699e7c699a6681b90738303ab318))
* **harness:** split the merged-worktree check out of removeMergedWorktree ([#2844](https://github.com/corekraft/kore/issues/2844)) ([0c4c154](https://github.com/corekraft/kore/commit/0c4c1546e384efd0ef7669621b8e2f82b8bdde02)), closes [#2676](https://github.com/corekraft/kore/issues/2676)


### Documentation

* **factory:** record the removal of the role-read-only guard in an ADR ([#2883](https://github.com/corekraft/kore/issues/2883)) ([5bd2b70](https://github.com/corekraft/kore/commit/5bd2b70cbf046fe1d7e5539a67c9e98053869e5a))
* **glossary:** anchor the eight index lines to their domain sections ([#2843](https://github.com/corekraft/kore/issues/2843)) ([43b0d79](https://github.com/corekraft/kore/commit/43b0d79b8059cc08091682f50f85722aa9d32659)), closes [#2842](https://github.com/corekraft/kore/issues/2842)
* **secrets:** accept ADRs 0167, 0168 and 0183 and enter their capabilities ([#2870](https://github.com/corekraft/kore/issues/2870)) ([8f9a134](https://github.com/corekraft/kore/commit/8f9a1347ff6c5ee2b65f7035926ee29ef1c7c5e4))

## [0.39.0](https://github.com/corekraft/kore/compare/v0.38.0...v0.39.0) (2026-11-30)


### Features

* **decision:** approve the decisions an untagged approve all listed ([#2776](https://github.com/corekraft/kore/issues/2776)) ([c9da83d](https://github.com/corekraft/kore/commit/c9da83d3b536604178c464c86886544f5e49e8ec))
* **decision:** post a reading on a decision's issue under the model marker ([#2820](https://github.com/corekraft/kore/issues/2820)) ([a49ec0d](https://github.com/corekraft/kore/commit/a49ec0d0a9195ece8e9119e5c9c0e0abc8ad42eb))
* **decision:** quote the outside-product counter-argument on the ask comment ([#2823](https://github.com/corekraft/kore/issues/2823)) ([66db2f4](https://github.com/corekraft/kore/commit/66db2f4051161c468123428c23b0c983f515538b))
* **decision:** read a decision's two-way route into its answer ([#2259](https://github.com/corekraft/kore/issues/2259)) ([#2822](https://github.com/corekraft/kore/issues/2822)) ([97c97d6](https://github.com/corekraft/kore/commit/97c97d666399e5ad3fd8ebc8b0b394f396ac3177))
* **decision:** read five reversibility lines behind decision-research-first ([#2828](https://github.com/corekraft/kore/issues/2828)) ([#2831](https://github.com/corekraft/kore/issues/2831)) ([ce2f497](https://github.com/corekraft/kore/commit/ce2f49783de041ee1072fc42736e38c28637f7f0))
* **decision:** refuse a brief without a counted outside-product verdict behind an off flag ([#2821](https://github.com/corekraft/kore/issues/2821)) ([e0c491f](https://github.com/corekraft/kore/commit/e0c491f89de2a435ba3b513d73e9360fe3ae87b6))
* **harness:** classify the full workflow as developer tooling ([#2774](https://github.com/corekraft/kore/issues/2774)) ([fc4299a](https://github.com/corekraft/kore/commit/fc4299a5190d7d93f76f07862873d51d6109f2e9))
* **harness:** record decision.overturned on an owner's reopen or edit of a defaulted decision ([#2767](https://github.com/corekraft/kore/issues/2767)) ([b199d8c](https://github.com/corekraft/kore/commit/b199d8cb8c1869961b06589cd00698b8ca5e4e60))
* **harness:** show the default share and reverted defaults by week in flow ladder ([#2819](https://github.com/corekraft/kore/issues/2819)) ([c43b198](https://github.com/corekraft/kore/commit/c43b1986493be14ba2af9ec51bea3030aa961a1a))
* **harness:** stream ledger.jsonl line by line instead of one string ([#2778](https://github.com/corekraft/kore/issues/2778)) ([089b53e](https://github.com/corekraft/kore/commit/089b53e8361298378067fb62d12f6bdb1986873c))
* **harness:** write adr new into a domain's folder once its charter is on main ([#2764](https://github.com/corekraft/kore/issues/2764)) ([837bbb3](https://github.com/corekraft/kore/commit/837bbb3e0d270892299961fcb27c5c0538c84dde))


### Bug fixes

* **config:** resolve an exemption adr only at its classified home ([#2734](https://github.com/corekraft/kore/issues/2734)) ([b278871](https://github.com/corekraft/kore/commit/b278871044a863b31f21fda856cd000e46518ccc))
* **harness:** group stalled-pane checks by session and pane once ([#2775](https://github.com/corekraft/kore/issues/2775)) ([f3c114e](https://github.com/corekraft/kore/commit/f3c114eed6c8794c1dcfb4a391b331d0d6af22d2)), closes [#2773](https://github.com/corekraft/kore/issues/2773) [#2673](https://github.com/corekraft/kore/issues/2673)
* **harness:** index merge, open and launch times once per merged-change read ([#2772](https://github.com/corekraft/kore/issues/2772)) ([9f84582](https://github.com/corekraft/kore/commit/9f8458201cb9feb40a575088b511bebc02776771)), closes [#2766](https://github.com/corekraft/kore/issues/2766) [#2673](https://github.com/corekraft/kore/issues/2673)
* **harness:** name the quoted heredoc tag when a read-only report is unquoted ([#2825](https://github.com/corekraft/kore/issues/2825)) ([ec9498e](https://github.com/corekraft/kore/commit/ec9498e0694755702e5cf7a4f16373bc4c41b154))
* **harness:** read a reporting role's quoted session report as data ([#2835](https://github.com/corekraft/kore/issues/2835)) ([#2839](https://github.com/corekraft/kore/issues/2839)) ([6ac423e](https://github.com/corekraft/kore/commit/6ac423e0ee4d211e80b1dbc6dc1b051c571c3b2a))
* **harness:** read the flow report's token readings once per writer dollars call ([#2768](https://github.com/corekraft/kore/issues/2768)) ([4c1c1d8](https://github.com/corekraft/kore/commit/4c1c1d8b93a19d3762a2e9d09b8669913e52d553))


### Documentation

* **agents:** run the decision commands in the coordinator's loop ([#2759](https://github.com/corekraft/kore/issues/2759)) ([a9fe640](https://github.com/corekraft/kore/commit/a9fe6404e9b96a604733fadc5951acb34c461bba)), closes [#2266](https://github.com/corekraft/kore/issues/2266)
* **decisions:** say outside the product in adr 0191's challenger clause ([#2824](https://github.com/corekraft/kore/issues/2824)) ([9134f8f](https://github.com/corekraft/kore/commit/9134f8f4bcc18a60b3ecf762979074b432ce0e29)), closes [#2637](https://github.com/corekraft/kore/issues/2637)
* **glossary:** make the root glossary the term index ([#2761](https://github.com/corekraft/kore/issues/2761)) ([9a9e709](https://github.com/corekraft/kore/commit/9a9e709f88b69b8c78a877d75b7631ae1a2de939))

## [0.38.0](https://github.com/corekraft/kore/compare/v0.37.0...v0.38.0) (2026-11-30)


### Features

* **adr:** resolve an adr only at its classified home ([#2729](https://github.com/corekraft/kore/issues/2729)) ([664e410](https://github.com/corekraft/kore/commit/664e410091d3e11fc37c8c4e6bed04ec952bd5f0))
* **decision:** add decision answer to close a decision on approve or option X ([#2691](https://github.com/corekraft/kore/issues/2691)) ([fe17c2d](https://github.com/corekraft/kore/commit/fe17c2d80282ee3999ae3c4eff01f0adc90a2cbc))
* **decision:** add decision inbox to write the inbox and digest into [#1923](https://github.com/corekraft/kore/issues/1923) ([#2745](https://github.com/corekraft/kore/issues/2745)) ([1123422](https://github.com/corekraft/kore/commit/11234228d3df6288b8ad3d7dd5f34b070bc60423))
* **decision:** add the decision default command, audited behind its flags ([#2751](https://github.com/corekraft/kore/issues/2751)) ([2029c75](https://github.com/corekraft/kore/commit/2029c75903d50a58b1d02a7ec2e67834058b271a))
* **decision:** embed the capability ladder's falls in the two-way digest ([#2699](https://github.com/corekraft/kore/issues/2699)) ([ab9e146](https://github.com/corekraft/kore/commit/ab9e146616315b1f6803fccef2822bfcced95d67))
* **decision:** hold makes a one-way wait and a question pauses the default ([#2711](https://github.com/corekraft/kore/issues/2711)) ([01ea2ba](https://github.com/corekraft/kore/commit/01ea2baf808e4100d6efe0671d36576abab086ac))
* **decision:** link each unasked merge's evidence in the two-way digest ([#2721](https://github.com/corekraft/kore/issues/2721)) ([0e1fade](https://github.com/corekraft/kore/commit/0e1fade994b73089e496a2a3d2b7a64c228abb71))
* **decision:** reject closes a decision and sends its dependents to triage ([#2696](https://github.com/corekraft/kore/issues/2696)) ([9893205](https://github.com/corekraft/kore/commit/9893205a37f14bca812186b149fb11668fb1f6c6))
* **flow:** report the declared two-way door share by week of merge ([#2663](https://github.com/corekraft/kore/issues/2663)) ([72f1b00](https://github.com/corekraft/kore/commit/72f1b0071189c053e4d532788dc4d5913f7fcba9))
* **harness:** scale the spec file budget with the vitest worker count ([#2672](https://github.com/corekraft/kore/issues/2672)) ([548635d](https://github.com/corekraft/kore/commit/548635d2d403aaa72a5326e3c59ae35d5ec5c9ee))
* **kb:** require scope platform on root adrs ([#2743](https://github.com/corekraft/kore/issues/2743)) ([7745506](https://github.com/corekraft/kore/commit/77455069fb6acf36545ad2e6d9e26229d2ce4637))
* **plan:** add the plan-feature skill that checks a feature's chain before filing ([#2448](https://github.com/corekraft/kore/issues/2448)) ([431272d](https://github.com/corekraft/kore/commit/431272d6356a58a8390af661ccd64bb328052512))
* **products:** audit that pull request paths stay inside their product ([#2748](https://github.com/corekraft/kore/issues/2748)) ([a0598fd](https://github.com/corekraft/kore/commit/a0598fd968c348fa2c9b05423f0dbf87b01765b8))


### Bug fixes

* **harness:** fold min and max and append in place in the flow report ([#2693](https://github.com/corekraft/kore/issues/2693)) ([7b3b82e](https://github.com/corekraft/kore/commit/7b3b82ed8cce1470ead83af5083b00f093a47a3c))
* **harness:** group flow events by idea once in the cost-waiting rows ([#2758](https://github.com/corekraft/kore/issues/2758)) ([1d60385](https://github.com/corekraft/kore/commit/1d603857ecf5b1b4edab373069d797cfa2ebeae9))
* **harness:** judge precheck reads the newest check run on a head ([#2686](https://github.com/corekraft/kore/issues/2686)) ([3a1d900](https://github.com/corekraft/kore/commit/3a1d900d764c70de4c0b421841f8582afdc9d46e)), closes [#2685](https://github.com/corekraft/kore/issues/2685)
* **harness:** read each idea's merge time once in the flow attribution ([#2755](https://github.com/corekraft/kore/issues/2755)) ([63929c7](https://github.com/corekraft/kore/commit/63929c7147aee71a673ac9e140a4115b5ddc11b3))
* **session:** settle a new session only on a report newer than the checkout's leftover ([#2730](https://github.com/corekraft/kore/issues/2730)) ([4882b82](https://github.com/corekraft/kore/commit/4882b8226c780234d13e22cf0d01eec0375e0c9e)), closes [#2132](https://github.com/corekraft/kore/issues/2132)


### Documentation

* **adr:** move the catalog-engine and names-certificates ADRs ([#2694](https://github.com/corekraft/kore/issues/2694)) ([e9650b5](https://github.com/corekraft/kore/commit/e9650b51bae4f1dc3d479e2332c151f754a6948d))
* **adr:** move the factory ADRs and split its glossary terms ([#2710](https://github.com/corekraft/kore/issues/2710)) ([929914d](https://github.com/corekraft/kore/commit/929914d985b8cf9df3b37b446d046c2aa67eaf79))
* **adr:** move the identity and telemetry ADRs ([#2690](https://github.com/corekraft/kore/issues/2690)) ([34e2b12](https://github.com/corekraft/kore/commit/34e2b12fb1ef40a3aec75e5e26d80da1e06b9354))
* **adr:** move the images ADRs ([#2698](https://github.com/corekraft/kore/issues/2698)) ([48bb7dc](https://github.com/corekraft/kore/commit/48bb7dc1a62c77a298ebd7e91c58a3935881ef99)), closes [#2444](https://github.com/corekraft/kore/issues/2444)
* **adr:** repoint the last old ADR paths ([#2727](https://github.com/corekraft/kore/issues/2727)) ([7afcfc7](https://github.com/corekraft/kore/commit/7afcfc722e2fd5d699d6bdb3ac6dded1a1852dce))
* **agents:** describe the domain layout and reading order ([#2747](https://github.com/corekraft/kore/issues/2747)) ([43b83a7](https://github.com/corekraft/kore/commit/43b83a74bffb472034097839cdb05e80047c450c))
* **agents:** name ADRs by number, not by file path ([#2752](https://github.com/corekraft/kore/issues/2752)) ([6f03076](https://github.com/corekraft/kore/commit/6f030767f57f9f5e9f7f29e9da42c8648c8f7ba2))
* **catalog-engine:** add the capabilities and glossary ([#2689](https://github.com/corekraft/kore/issues/2689)) ([1049ba0](https://github.com/corekraft/kore/commit/1049ba07a5ab61335d713850883ba61cd1ee4415))
* **domains:** add the shared and two-meaning terms the charters found ([#2732](https://github.com/corekraft/kore/issues/2732)) ([27e30e0](https://github.com/corekraft/kore/commit/27e30e0a2e26463924091eda7637b02ee5231a4e))
* **domains:** add the telemetry charter, capabilities and glossary ([#2687](https://github.com/corekraft/kore/issues/2687)) ([7691c2d](https://github.com/corekraft/kore/commit/7691c2d348ed42fe64e5265fba15897ac7ca72a3))
* **domains:** apply the who-asks-whom and products-table follow-ups ([#2728](https://github.com/corekraft/kore/issues/2728)) ([ee21b0d](https://github.com/corekraft/kore/commit/ee21b0d18af8c788db9226e0798b46cfdd365153))
* **domains:** claim the unowned files and cite the name-serving carve-outs ([#2742](https://github.com/corekraft/kore/issues/2742)) ([3496c15](https://github.com/corekraft/kore/commit/3496c153456f732705ce5eae80e689f7b21181fb))
* **domains:** share the environment lock and align the candidate entry ([#2733](https://github.com/corekraft/kore/issues/2733)) ([ce617fd](https://github.com/corekraft/kore/commit/ce617fd8b0c7a2064f0014dd747bf670eca33a00))
* **factory:** add the capabilities and glossary ([#2697](https://github.com/corekraft/kore/issues/2697)) ([f2c0062](https://github.com/corekraft/kore/commit/f2c0062210f19376a1e75af0af9773a958edbf43))
* **glossary:** define the shared lane, testing and work graph terms in the context map ([#2757](https://github.com/corekraft/kore/issues/2757)) ([4c17b7b](https://github.com/corekraft/kore/commit/4c17b7bfb723fed0b03d2c0e54aadbcd78d8e5a3)), closes [#2318](https://github.com/corekraft/kore/issues/2318)
* **glossary:** move the delivery loop and role terms to the factory glossary ([#2749](https://github.com/corekraft/kore/issues/2749)) ([54aa2b6](https://github.com/corekraft/kore/commit/54aa2b63095eb576bbc1a1d44790965193192770))
* **glossary:** move the flag, backup, app and image terms to their domains ([#2750](https://github.com/corekraft/kore/issues/2750)) ([a05c1ab](https://github.com/corekraft/kore/commit/a05c1abc426fe0bb6962da65d2ca73f119c8b410))
* **glossary:** move the self-improvement and progress terms to the factory glossary ([#2754](https://github.com/corekraft/kore/issues/2754)) ([d80c74e](https://github.com/corekraft/kore/commit/d80c74e45574618955921cb773d851c732834f7a))
* **identity:** draft the identity and access charter, capabilities and glossary ([#2682](https://github.com/corekraft/kore/issues/2682)) ([f76271f](https://github.com/corekraft/kore/commit/f76271fbf326785120d0dcf32411201da8683965))
* **images:** add the capabilities and glossary ([#2692](https://github.com/corekraft/kore/issues/2692)) ([d537d16](https://github.com/corekraft/kore/commit/d537d1603dbea2b3748a7b31550008f8c055c412))

## [0.37.0](https://github.com/corekraft/kore/compare/v0.36.0...v0.37.0) (2026-11-30)


### Features

* **agents:** add the product lead and start roles as hc terminals ([#2659](https://github.com/corekraft/kore/issues/2659)) ([86e4077](https://github.com/corekraft/kore/commit/86e4077bc5540ebe5116856091376ca93ffcdc3c))
* **agents:** put the factory-only roles in .claude/agents and read every role there ([#2666](https://github.com/corekraft/kore/issues/2666)) ([8792a3d](https://github.com/corekraft/kore/commit/8792a3d53cedaf7be2f5a75f9ed918ce3974c46d))
* **decision:** list the two-way digest since a date ([#2596](https://github.com/corekraft/kore/issues/2596)) ([f9cbd4c](https://github.com/corekraft/kore/commit/f9cbd4c6cff69d9ca13791843db16e08edc74804))
* **decision:** turn decision-two-way-check on in local under the owner's waiver ([#2667](https://github.com/corekraft/kore/issues/2667)) ([16edc49](https://github.com/corekraft/kore/commit/16edc4922c5502425daef2efe75c8c94a3def118))
* **harness:** class .codex/skills links as developer tooling ([#2645](https://github.com/corekraft/kore/issues/2645)) ([01a751a](https://github.com/corekraft/kore/commit/01a751a9c516e91bd74183465c730b542b8de22b))
* **harness:** plan resume writes and reads one Resume comment per issue ([#2616](https://github.com/corekraft/kore/issues/2616)) ([166e821](https://github.com/corekraft/kore/commit/166e8216b8de7557d7aeb3628a3820f1fb556d29))
* **harness:** start the factory roles through session spawn behind factory-roles ([#2148](https://github.com/corekraft/kore/issues/2148)) ([7453de7](https://github.com/corekraft/kore/commit/7453de79cc4d7017bd5895248849ad0d92501852))
* **harness:** turn factory-roles on in local under the owner's waiver ([#2662](https://github.com/corekraft/kore/issues/2662)) ([ad5048a](https://github.com/corekraft/kore/commit/ad5048a3ecb349621a0361f7f4a8a8a2077c9608))
* **kore:** accept the release locks on an offline platform render ([#2631](https://github.com/corekraft/kore/issues/2631)) ([1f24122](https://github.com/corekraft/kore/commit/1f2412287d5327008b49494449133a5e40705fda))


### Bug fixes

* **ci:** find moved ADRs in the exemption check and read kb-check history in one git log ([#2677](https://github.com/corekraft/kore/issues/2677)) ([87e97d8](https://github.com/corekraft/kore/commit/87e97d8d0564f641a7abb4bcb1d75f0c04f2dadf))
* **ci:** speed up the ownership check and fix paths the adr moves broke ([#2683](https://github.com/corekraft/kore/issues/2683)) ([24cb0e0](https://github.com/corekraft/kore/commit/24cb0e05dd58f18cc2ea15280bd66d0555bfe133))
* **docs:** classify ADR 0198 and point the local charter at its moved ADR 0188 ([#2665](https://github.com/corekraft/kore/issues/2665)) ([929a7c7](https://github.com/corekraft/kore/commit/929a7c76b647693e93fbdc98ad1eb3da7e109155))
* **ideas:** write idea 0102 parent as issue [#2222](https://github.com/corekraft/kore/issues/2222) ([#2670](https://github.com/corekraft/kore/issues/2670)) ([a52c9d7](https://github.com/corekraft/kore/commit/a52c9d747241bace1e76d15cb23fa0520e266488))


### Refactoring

* **harness:** decommission the factory-roles flag; every role reads .claude/agents ([#2671](https://github.com/corekraft/kore/issues/2671)) ([3051166](https://github.com/corekraft/kore/commit/3051166b9f50900a34d2fd3f0cb9e94cda43c96d))


### Documentation

* **adr:** move the portal, local-environment, policy and data-services ADRs ([#2681](https://github.com/corekraft/kore/issues/2681)) ([54d6cff](https://github.com/corekraft/kore/commit/54d6cfff361d8a57b39b5c103d463655d3468780))
* **adr:** move the secrets, host-node, suborg and golden-path ADRs ([#2664](https://github.com/corekraft/kore/issues/2664)) ([3ac6cbe](https://github.com/corekraft/kore/commit/3ac6cbe04e730948564b443ae1c591dbb05d4424))
* **adr:** move the signals-alerts, name-serving, evidence-activation and data-protection ADRs ([#2657](https://github.com/corekraft/kore/issues/2657)) ([707e1c1](https://github.com/corekraft/kore/commit/707e1c1236119afc01bd46a1ab213203eb24df9a)), closes [#2428](https://github.com/corekraft/kore/issues/2428) [#2429](https://github.com/corekraft/kore/issues/2429) [#2430](https://github.com/corekraft/kore/issues/2430) [#2431](https://github.com/corekraft/kore/issues/2431)
* **agents:** name the decision post commands in the researcher and challenger prompts ([#2632](https://github.com/corekraft/kore/issues/2632)) ([33f1358](https://github.com/corekraft/kore/commit/33f135869a52ecda7be9a0a052695e78a9f96d7e))
* **domains:** add the data services charter, capabilities and glossary ([#2660](https://github.com/corekraft/kore/issues/2660)) ([60887ed](https://github.com/corekraft/kore/commit/60887ed7c4df45df824486e98e2542d1f7555b8a))
* **domains:** add the local environment charter, capabilities and glossary ([#2652](https://github.com/corekraft/kore/issues/2652)) ([753dc77](https://github.com/corekraft/kore/commit/753dc776a5315552fafdef4066d8305b8262dae6))
* **policy:** charter, capabilities and glossary for Admission policy (dormant) ([#2654](https://github.com/corekraft/kore/issues/2654)) ([368d175](https://github.com/corekraft/kore/commit/368d1756134c74705e86599ea3ea0c1e89ca309c))

## [0.36.0](https://github.com/corekraft/kore/compare/v0.35.0...v0.36.0) (2026-11-30)


### Features

* **decision:** record the two-way route beside each verdict behind an off flag ([#2605](https://github.com/corekraft/kore/issues/2605)) ([187a567](https://github.com/corekraft/kore/commit/187a5674ef7b742ed5909b05d2e6fa0b94d04551))
* **guardrail:** register graph-check-whole in the inventory in audit mode ([#2614](https://github.com/corekraft/kore/issues/2614)) ([14d92ea](https://github.com/corekraft/kore/commit/14d92ea9d8e7b07ca7c97f504d44322cd0f6dbce)), closes [#2455](https://github.com/corekraft/kore/issues/2455)
* **harness:** docs-only evidence needs no local kb-check run, as CI check runs it ([#2649](https://github.com/corekraft/kore/issues/2649)) ([e8196e8](https://github.com/corekraft/kore/commit/e8196e8645e2587b2e33809628e0b552948ae0f3))


### Bug fixes

* **domains:** rank the two names-certificates capabilities ([#2651](https://github.com/corekraft/kore/issues/2651)) ([8743d98](https://github.com/corekraft/kore/commit/8743d9897e16da61fd73d4c3e29f172f291a376a))
* **judge:** read coverage from the split check.yml suite jobs ([#2647](https://github.com/corekraft/kore/issues/2647)) ([6e4a8ae](https://github.com/corekraft/kore/commit/6e4a8aec1eb969dc944b62bc314479b2688abe88))


### Documentation

* **domains:** add the names and certificates charter, capabilities and glossary ([#2639](https://github.com/corekraft/kore/issues/2639)) ([f3641fb](https://github.com/corekraft/kore/commit/f3641fb3b0d3c88442dc60bfeeef3a2b1ca7a9c3)), closes [#2299](https://github.com/corekraft/kore/issues/2299)

## [0.35.0](https://github.com/corekraft/kore/compare/v0.34.0...v0.35.0) (2026-11-30)


### Features

* **adr:** move one domain's ADRs and rewrite every link to them ([#2565](https://github.com/corekraft/kore/issues/2565)) ([b148fb5](https://github.com/corekraft/kore/commit/b148fb5268e5365819d5e017bab585bcb476d984))
* **agents:** add the lab-proven decision-brief rules to the researcher and challenger ([#2630](https://github.com/corekraft/kore/issues/2630)) ([e4fd66c](https://github.com/corekraft/kore/commit/e4fd66c95cdc3e516d98ce7740d2dd5c9307fb28))
* **decision:** decision post brief files a brief issue under its sender line and model ([#2587](https://github.com/corekraft/kore/issues/2587)) ([1a3a970](https://github.com/corekraft/kore/commit/1a3a970a930b7e777b04d1f365ba9a209600cfba))
* **harness:** find and number ADRs in every decisions folder ([#2541](https://github.com/corekraft/kore/issues/2541)) ([c84562d](https://github.com/corekraft/kore/commit/c84562dade657dfcd0b1723816042a2b6ecbdf08))
* **harness:** flow constraint groups WIP by product and shape stage ([#2586](https://github.com/corekraft/kore/issues/2586)) ([33910e8](https://github.com/corekraft/kore/commit/33910e809b47fa763bb2d61131528ad01fcc0574))
* **harness:** record an issue reopen and count it as a fall in flow ladder ([#2528](https://github.com/corekraft/kore/issues/2528)) ([43454d9](https://github.com/corekraft/kore/commit/43454d9cbaa14344507915e4b651ff1e12f875d0))
* **harness:** record the ranking file from the owner's untagged reply ([#2561](https://github.com/corekraft/kore/issues/2561)) ([88a8b91](https://github.com/corekraft/kore/commit/88a8b9183cf29a9c38986801a6a314a3ae4108ad))
* **harness:** stop the resident hook server when idle or when its checkout is gone ([#2556](https://github.com/corekraft/kore/issues/2556)) ([9936dd4](https://github.com/corekraft/kore/commit/9936dd48f0521283025e7d33de54c64f7203562d)), closes [#2539](https://github.com/corekraft/kore/issues/2539)
* **harness:** the ladder reads the ADR path to decided from decided-by ([#2564](https://github.com/corekraft/kore/issues/2564)) ([dbc9820](https://github.com/corekraft/kore/commit/dbc9820df533da2d02d2b2343b6b3176f0d92791))
* **hooks:** route guard and feedback through the hook server behind hook-server ([#2641](https://github.com/corekraft/kore/issues/2641)) ([229dd29](https://github.com/corekraft/kore/commit/229dd298b8ce0c6b4dc639fc3f9cf7799b757ecd))
* **queue:** land approved PRs one at a time through judge merge ([#2550](https://github.com/corekraft/kore/issues/2550)) ([61d9c26](https://github.com/corekraft/kore/commit/61d9c261e02c81d2c9e71fa15ca7a37c5d0e0c18))
* **session:** session exec stamps KORE_ROLE, KORE_AGENT and KORE_MODEL into the pane environment ([#2580](https://github.com/corekraft/kore/issues/2580)) ([a93f572](https://github.com/corekraft/kore/commit/a93f5729b97c53d32a7a7a44e736c4973972852a)), closes [#2576](https://github.com/corekraft/kore/issues/2576)


### Bug fixes

* **harness:** graph-check's shape rule skips open spec issues ([#2579](https://github.com/corekraft/kore/issues/2579)) ([f359482](https://github.com/corekraft/kore/commit/f359482cb46b5a5bda9e4c6a1ce3ab979005f11a)), closes [#2531](https://github.com/corekraft/kore/issues/2531)
* **harness:** session wait spec passes from the repository root ([#2585](https://github.com/corekraft/kore/issues/2585)) ([bbb8db1](https://github.com/corekraft/kore/commit/bbb8db155f00cda3f49e96c120e5a180092cc97a))
* **harness:** skip hc event lines that are no event and tell the owner when the watch stops ([#2591](https://github.com/corekraft/kore/issues/2591)) ([3e7831b](https://github.com/corekraft/kore/commit/3e7831be45009667e0d0c79a6dd9852bf50755d8)), closes [#2066](https://github.com/corekraft/kore/issues/2066)
* **harness:** write one mermaid fence for a pre-fenced diagram ([#2575](https://github.com/corekraft/kore/issues/2575)) ([b3a0145](https://github.com/corekraft/kore/commit/b3a014572190f321669e916f0528f6537735c179)), closes [#2571](https://github.com/corekraft/kore/issues/2571)
* **hook:** the read-only guard drops a quoted heredoc body for decision post brief and verdict ([#2606](https://github.com/corekraft/kore/issues/2606)) ([2870c2e](https://github.com/corekraft/kore/commit/2870c2e64a532332a949bd47db2a93f7a5df01ab))
* **ranking:** pre-fill single-product capabilities, check charter PRs ([#2628](https://github.com/corekraft/kore/issues/2628)) ([8a367d0](https://github.com/corekraft/kore/commit/8a367d0fa95d2ae77f0c4291eb6a7ee519edd056))


### Documentation

* **adr:** move the app-flags ADR into its domain and split its terms ([#2600](https://github.com/corekraft/kore/issues/2600)) ([e0ccc9e](https://github.com/corekraft/kore/commit/e0ccc9ef885375781a5e3ba3e8c0d94daa2c28f1)), closes [#2421](https://github.com/corekraft/kore/issues/2421)
* **adr:** move the app-release ADR into its domain and split its terms ([#2626](https://github.com/corekraft/kore/issues/2626)) ([4dc3a20](https://github.com/corekraft/kore/commit/4dc3a20b83264086f14bd22fccf9898299902ea4)), closes [#2422](https://github.com/corekraft/kore/issues/2422)
* **domains:** add the data protection and recovery charter, capabilities and glossary ([#2574](https://github.com/corekraft/kore/issues/2574)) ([ae30dd4](https://github.com/corekraft/kore/commit/ae30dd45a2236ea6e5ae9b6b51ea279f6a3124f7))
* **domains:** add the evidence and activation charter, capabilities and glossary ([#2562](https://github.com/corekraft/kore/issues/2562)) ([ee645c6](https://github.com/corekraft/kore/commit/ee645c62fc64779bbe4fb699c37aa8e1b2035cc5))
* **domains:** add the golden-path app kit charter, capabilities and glossary ([#2623](https://github.com/corekraft/kore/issues/2623)) ([f453581](https://github.com/corekraft/kore/commit/f45358138433d0434d5bdbd89adc37c0578e2941))
* **domains:** add the host and node charter, capabilities and glossary ([#2598](https://github.com/corekraft/kore/issues/2598)) ([807c61b](https://github.com/corekraft/kore/commit/807c61be3df3245786c732290e601f99e098dfa3))
* **domains:** add the name serving charter, capabilities and glossary ([#2552](https://github.com/corekraft/kore/issues/2552)) ([8069ab8](https://github.com/corekraft/kore/commit/8069ab8ac862e0ba9a70d2dc61352663cb3fdef0))
* **domains:** add the secrets charter, capabilities and glossary ([#2590](https://github.com/corekraft/kore/issues/2590)) ([fb1bc50](https://github.com/corekraft/kore/commit/fb1bc50ab95e06e433ead798f746679965b39065))
* **domains:** add the suborg tenancy charter, capabilities and glossary ([#2597](https://github.com/corekraft/kore/issues/2597)) ([29d29ba](https://github.com/corekraft/kore/commit/29d29ba132995547e7018853d12bb6208ea607a6))
* **domains:** rank the five cross-domain products from the owner's reply ([#2601](https://github.com/corekraft/kore/issues/2601)) ([b5aec65](https://github.com/corekraft/kore/commit/b5aec653653f679e00c98195c8cc7f1574159472))
* **ideas:** record the idea 0099 outcome as confirmed ([#2608](https://github.com/corekraft/kore/issues/2608)) ([955002e](https://github.com/corekraft/kore/commit/955002ec56dae8180f61b6dd2c9fcb2d3487df4c))
* **ideas:** record the poll-schedule idea ([#2558](https://github.com/corekraft/kore/issues/2558)) ([4de5253](https://github.com/corekraft/kore/commit/4de5253857ad3eb03dcd27278b0c9e7481b077a3))
* **ideas:** record the poll-schedule outcome for idea 0100 ([#2578](https://github.com/corekraft/kore/issues/2578)) ([731d428](https://github.com/corekraft/kore/commit/731d42811797d9e0045217c8849df2e4cbd49ff8))
* **plans:** reconcile plan 18 with delivered work ([#2566](https://github.com/corekraft/kore/issues/2566)) ([94d88ce](https://github.com/corekraft/kore/commit/94d88ce41e10cdb88ddd83b66171208dc1d6786c))
* **plans:** reconcile plan 18 with delivered work ([#2583](https://github.com/corekraft/kore/issues/2583)) ([72e1521](https://github.com/corekraft/kore/commit/72e15212dabdfefe63260ef29eca6e124dde4465))
* **plans:** reconcile plan 18 with delivered work ([#2592](https://github.com/corekraft/kore/issues/2592)) ([3acd2cc](https://github.com/corekraft/kore/commit/3acd2ccee9ec72de375e40dcc6fe1a02255fd9a1))
* **plans:** reconcile plan 18 with delivered work ([#2604](https://github.com/corekraft/kore/issues/2604)) ([e787ed2](https://github.com/corekraft/kore/commit/e787ed22796085eb3975540f2871dd00a6287a61))
* **plans:** reconcile plan 18 with delivered work ([#2607](https://github.com/corekraft/kore/issues/2607)) ([196533c](https://github.com/corekraft/kore/commit/196533c081192738ee533b2597b1c1ffcde03c90))
* **plans:** reconcile plan 18 with delivered work ([#2617](https://github.com/corekraft/kore/issues/2617)) ([2502217](https://github.com/corekraft/kore/commit/25022170bd5888c0b66ba5994fa9bd30da14baa8)), closes [#2156](https://github.com/corekraft/kore/issues/2156)
* **plans:** reconcile plan 18 with delivered work ([#2638](https://github.com/corekraft/kore/issues/2638)) ([cd3f65a](https://github.com/corekraft/kore/commit/cd3f65ab5bdb4236daa20d19a9c3c7c77fc345d7))

## [0.34.0](https://github.com/corekraft/kore/compare/v0.33.0...v0.34.0) (2026-11-29)


### Features

* **adr:** print an ADR's path from its number ([#2476](https://github.com/corekraft/kore/issues/2476)) ([32cb98c](https://github.com/corekraft/kore/commit/32cb98c3a3d48d500842a424811e1be29e8a00e0)), closes [#2308](https://github.com/corekraft/kore/issues/2308)
* **agents:** add the researcher and challenger decision-brief definitions ([#2368](https://github.com/corekraft/kore/issues/2368)) ([3bf784c](https://github.com/corekraft/kore/commit/3bf784c4227e6a52c0eca4dedb4dc2a8f72e4977))
* **agents:** install the lanes' tooling from the agents role ([#2419](https://github.com/corekraft/kore/issues/2419)) ([293263a](https://github.com/corekraft/kore/commit/293263aa32a033bd76912c6516e50dc09a995394)), closes [#2180](https://github.com/corekraft/kore/issues/2180)
* **decision:** decide a two-way default on silence by a pure rule ([#2397](https://github.com/corekraft/kore/issues/2397)) ([a27ce35](https://github.com/corekraft/kore/commit/a27ce356cfa00d1e962ab42fef72512cd5c8e249)), closes [#2263](https://github.com/corekraft/kore/issues/2263)
* **decision:** render the inbox one-way by unblock count, then two-way by default date ([#2386](https://github.com/corekraft/kore/issues/2386)) ([dcab080](https://github.com/corekraft/kore/commit/dcab0801c34a880dc6469afc809ccd97e4ed0a18))
* **decision:** render the two-way digest from typed items, counts first ([#2378](https://github.com/corekraft/kore/issues/2378)) ([ad1987c](https://github.com/corekraft/kore/commit/ad1987c1d54783b849f269d4d24f1547a24c9786))
* **decision:** reserve product scope and architecture in the reserved list ([#2357](https://github.com/corekraft/kore/issues/2357)) ([5ab22ee](https://github.com/corekraft/kore/commit/5ab22eecccf8ef9f85f9a1c0ee045667f12078fa))
* **decision:** route a brief to the advisor, two-way or one-way by a pure check ([#2391](https://github.com/corekraft/kore/issues/2391)) ([49da3aa](https://github.com/corekraft/kore/commit/49da3aaff0f6e0ffa16f41e187eafdf8128ee658)), closes [#2253](https://github.com/corekraft/kore/issues/2253)
* **flow:** compute a capability's rung from its GitHub facts as of a time ([#2379](https://github.com/corekraft/kore/issues/2379)) ([ed27256](https://github.com/corekraft/kore/commit/ed27256c351bc364c7864ed3cb7630a610570f27))
* **flow:** flow ladder prints the time to first live capability of ship-an-app ([#2418](https://github.com/corekraft/kore/issues/2418)) ([d7bcfad](https://github.com/corekraft/kore/commit/d7bcfadb1468fc5ce692c80beab23295bc7a0ce3))
* **flow:** harness flow ladder prints each capability's rung, climbs, falls and mismatches ([#2398](https://github.com/corekraft/kore/issues/2398)) ([abb419c](https://github.com/corekraft/kore/commit/abb419cb62c3bc9618dc84f6a6948b0427bd6d3b))
* **flow:** show WIP per stage against the plan 18 flow limits ([#2400](https://github.com/corekraft/kore/issues/2400)) ([23a3f04](https://github.com/corekraft/kore/commit/23a3f04d2f13eb823bb1f79b9450f4378e90affb))
* **guard:** audit a kore/evidence status posted outside pr evidence ([#2451](https://github.com/corekraft/kore/issues/2451)) ([19d7926](https://github.com/corekraft/kore/commit/19d7926bfe9c4182d28f6f7639d906b714a851a5)), closes [#2211](https://github.com/corekraft/kore/issues/2211)
* **harness:** a live proof's Proof part shows its recorded kore-vps outcome ([#2519](https://github.com/corekraft/kore/issues/2519)) ([908c328](https://github.com/corekraft/kore/commit/908c32815698bb12b648b0b8b738cf1bbd2fa2f6))
* **harness:** capability status writes each status from its evidence ([#2374](https://github.com/corekraft/kore/issues/2374)) ([0ba6392](https://github.com/corekraft/kore/commit/0ba639272b2577250a02596e22c541c4dae94ddf))
* **harness:** count the capability ladder's climbs and falls per week ([#2389](https://github.com/corekraft/kore/issues/2389)) ([f399a8d](https://github.com/corekraft/kore/commit/f399a8d31c97319c9bb8313a4c7976d5a8eee2be)), closes [#2175](https://github.com/corekraft/kore/issues/2175)
* **harness:** flow constraint prints the PR wait beside the other waits ([#2496](https://github.com/corekraft/kore/issues/2496)) ([a2ed897](https://github.com/corekraft/kore/commit/a2ed897a2ee4d2ef0d935bf9d42c08137b148e3e))
* **harness:** flow constraint prints the three waits and names the largest ([#2376](https://github.com/corekraft/kore/issues/2376)) ([41c5fe4](https://github.com/corekraft/kore/commit/41c5fe456ef398051e6962e33e32824b11d7747a))
* **harness:** flow constraint shows the send-back share and host load ([#2478](https://github.com/corekraft/kore/issues/2478)) ([7be8f86](https://github.com/corekraft/kore/commit/7be8f867032bac5acd745714d48526835c92eb59))
* **harness:** lanes sync ends each pass with the whole-graph check's report ([#2457](https://github.com/corekraft/kore/issues/2457)) ([cd45806](https://github.com/corekraft/kore/commit/cd458062a006b90dd60933463bf034e5bdadea2d))
* **harness:** lanes sync proposes the next product lead ([#2511](https://github.com/corekraft/kore/issues/2511)) ([a757ca1](https://github.com/corekraft/kore/commit/a757ca1cabf1e7c8bd206124baeb2f267c8c923b))
* **harness:** measure hook CPU and serve hooks from a resident process behind hook-server ([#2464](https://github.com/corekraft/kore/issues/2464)) ([a6570a0](https://github.com/corekraft/kore/commit/a6570a0f4b5b8ac4adb11538783bacd3fa564c77))
* **harness:** order rehearsed flags for kore-vps bring-up slots ([#2542](https://github.com/corekraft/kore/issues/2542)) ([a544b6b](https://github.com/corekraft/kore/commit/a544b6b3942f6dc12b2a3aad79ae390ebed62ba4))
* **harness:** plan ranking-ask posts the ranking item to the owner inbox ([#2525](https://github.com/corekraft/kore/issues/2525)) ([2553a0b](https://github.com/corekraft/kore/commit/2553a0b6d5bf37319c68ff7a2b25dbb0e342f6ec))
* **harness:** poll the ledger on one schedule behind poll-schedule ([#2420](https://github.com/corekraft/kore/issues/2420)) ([bf32b3d](https://github.com/corekraft/kore/commit/bf32b3d77b44a1e8e45160a2b6a6c938a77d9fa8))
* **harness:** pr evidence chooses a profile and writes the Diagram part ([#2380](https://github.com/corekraft/kore/issues/2380)) ([c7b5008](https://github.com/corekraft/kore/commit/c7b500873046e761e9a1ec7b498ec92873d1514f))
* **harness:** pr evidence picks a docs-only profile with a kb-check Run ([#2477](https://github.com/corekraft/kore/issues/2477)) ([d92b194](https://github.com/corekraft/kore/commit/d92b194f6aa88316959cac2f4db6ff4b2dbbfab3))
* **harness:** pr evidence proves named tests fail at the merge base ([#2362](https://github.com/corekraft/kore/issues/2362)) ([864aae4](https://github.com/corekraft/kore/commit/864aae47e9716088f44ef99c3034b80af6fc6373))
* **harness:** pr evidence renders a contract's overlays byte for byte at the merge base and head ([#2491](https://github.com/corekraft/kore/issues/2491)) ([1b03feb](https://github.com/corekraft/kore/commit/1b03feb5ec9b12d7afb882b545ac4aa90d07375d))
* **harness:** products check audits each open issue's product label ([#2475](https://github.com/corekraft/kore/issues/2475)) ([a0c95b9](https://github.com/corekraft/kore/commit/a0c95b916e528f95225a2c69bac3d820cef4107c))
* **harness:** session spawn verifies a researcher's or challenger's model before its brief ([#2393](https://github.com/corekraft/kore/issues/2393)) ([0775921](https://github.com/corekraft/kore/commit/077592198208b199ebd86dfa34ecdab04243ac9f))
* **judge:** judge-evidence checklist item in audit, with would-refuse ledger events ([#2399](https://github.com/corekraft/kore/issues/2399)) ([debd700](https://github.com/corekraft/kore/commit/debd7008cfa2be26f8a3135ea4b42a952d36c165))
* **kb:** kb-check fails on overlapping owns and warns on unowned files ([#2366](https://github.com/corekraft/kore/issues/2366)) ([0a8d210](https://github.com/corekraft/kore/commit/0a8d21073fd1a361e2751ee16b008039576711cd))
* **kb:** kb-check reports a capability's missing fields and a term defined twice in one glossary ([#2490](https://github.com/corekraft/kore/issues/2490)) ([7eb0027](https://github.com/corekraft/kore/commit/7eb00276655d480dbd0d07755a72c4b5714b11d2)), closes [#2280](https://github.com/corekraft/kore/issues/2280)
* **kb:** resolve a bare ADR: NNNN code marker in either decision folder ([#2394](https://github.com/corekraft/kore/issues/2394)) ([c1a7e36](https://github.com/corekraft/kore/commit/c1a7e36cd9905f062bae180882a5eeeefd2f6236))
* **lanes:** stop idle product leads and brief product documents ([#2549](https://github.com/corekraft/kore/issues/2549)) ([71c8f47](https://github.com/corekraft/kore/commit/71c8f47367719d326b65650bf3ca4842d35ca252))
* **ledger:** overturnEvents takes the decision's sender line as a parameter ([#2454](https://github.com/corekraft/kore/issues/2454)) ([3bf9707](https://github.com/corekraft/kore/commit/3bf9707e84d52b83f9cf06f906cdc4795bc73e3e)), closes [#2185](https://github.com/corekraft/kore/issues/2185)
* **plan:** add the graph-check rules over the work graph ([#2385](https://github.com/corekraft/kore/issues/2385)) ([99a82e5](https://github.com/corekraft/kore/commit/99a82e5e1b691ad5882c3286e8ea946f11bfb0f3))
* **plan:** graph-check --all checks the whole open graph in audit mode ([#2447](https://github.com/corekraft/kore/issues/2447)) ([ea80163](https://github.com/corekraft/kore/commit/ea80163012b73d662838fd7f0e92e6b937cee50c))
* **plan:** graph-check --measure reports the trial's three numbers and gate ([#2461](https://github.com/corekraft/kore/issues/2461)) ([caf5ade](https://github.com/corekraft/kore/commit/caf5adee4598b4df9d01e50825049730c613ad9e))
* **plan:** graph-check checks one feature's work graph ([#2411](https://github.com/corekraft/kore/issues/2411)) ([da6334c](https://github.com/corekraft/kore/commit/da6334c546714237d51b93f7bcadd07bb9f4d130))
* **plan:** graph-check flags shared files and cross-product build edges ([#2395](https://github.com/corekraft/kore/issues/2395)) ([7cb2c1b](https://github.com/corekraft/kore/commit/7cb2c1b481c207baf8ccad8b21694b88954051a6))
* **plan:** read and schema-check the cross-domain product ranking ([#2387](https://github.com/corekraft/kore/issues/2387)) ([0a5dea2](https://github.com/corekraft/kore/commit/0a5dea2116bd1adcd294468f751697c759c3cc85))
* **platform:** kore platform render --offline renders without a kubectl call ([#2466](https://github.com/corekraft/kore/issues/2466)) ([ff0c3d4](https://github.com/corekraft/kore/commit/ff0c3d43ce3e33acd29add50273ea67957907cfa)), closes [#2446](https://github.com/corekraft/kore/issues/2446)
* **products:** label each open issue with its product from the context map ([#2456](https://github.com/corekraft/kore/issues/2456)) ([720169e](https://github.com/corekraft/kore/commit/720169e5598ce9c206a96cdf728bb9cd37b8ee3c))
* **proof:** proof rehearse runs a flag's tests and renders it at the head commit ([#2480](https://github.com/corekraft/kore/issues/2480)) ([5d60621](https://github.com/corekraft/kore/commit/5d6062106a6f4f664f8c8a52d2fd17bf9fbe17dd))
* **queue:** count an item's open transitive dependents and its directly ready ones ([#2373](https://github.com/corekraft/kore/issues/2373)) ([26d80b9](https://github.com/corekraft/kore/commit/26d80b9c3869e18bcbedcaa2f855f60d5b6b0913))
* **queue:** lanes-ready computes class and score from the product ranking ([#2402](https://github.com/corekraft/kore/issues/2402)) ([3c282ce](https://github.com/corekraft/kore/commit/3c282ce9ed1680a9a86476565e08eab6779f8a8a))
* **queue:** lanes-ready reports the flow limits in audit ([#2492](https://github.com/corekraft/kore/issues/2492)) ([f359de2](https://github.com/corekraft/kore/commit/f359de27d519199bcae66ebc4e23c8b79a08be04))
* **queue:** plan the merge queue in computed-priority order ([#2540](https://github.com/corekraft/kore/issues/2540)) ([5325bc6](https://github.com/corekraft/kore/commit/5325bc6a6786a4b4a21ab46afc2cd93d71cb8595)), closes [#2229](https://github.com/corekraft/kore/issues/2229)
* **queue:** read the unblock counter's edges from graph's GitHub reader ([#2396](https://github.com/corekraft/kore/issues/2396)) ([00892da](https://github.com/corekraft/kore/commit/00892da5c687e3a82bdc11f283ef8e05879a6e6b)), closes [#2255](https://github.com/corekraft/kore/issues/2255)


### Bug fixes

* **decision:** leave product scope and architecture out of the reserved-matcher spec ([#2485](https://github.com/corekraft/kore/issues/2485)) ([f21f065](https://github.com/corekraft/kore/commit/f21f0654a04c272d510fa66bc64224f43fe42001)), closes [#2482](https://github.com/corekraft/kore/issues/2482)
* **harness:** bound ledger poll-github by a rate reserve and a request budget ([#2537](https://github.com/corekraft/kore/issues/2537)) ([0bba626](https://github.com/corekraft/kore/commit/0bba62656f1f2e7f85a6b6c33a2a16597c833b78))
* **harness:** catch up a stale poll window through since= and a 10-page bound ([#2489](https://github.com/corekraft/kore/issues/2489)) ([f3e0ff8](https://github.com/corekraft/kore/commit/f3e0ff8a5e5616bcc83511b0735d43b03a519169))
* **harness:** guard the researcher and challenger panes as read-only roles ([#2383](https://github.com/corekraft/kore/issues/2383)) ([2acccdd](https://github.com/corekraft/kore/commit/2acccddf6f8862fb3f66b18bcd9115fc697ed510)), closes [#2377](https://github.com/corekraft/kore/issues/2377)
* **harness:** lanes sync closes with --force so a blocked bd item still closes ([#2468](https://github.com/corekraft/kore/issues/2468)) ([dd44d84](https://github.com/corekraft/kore/commit/dd44d84be168fb64ce87d00da87543e2fa80d534)), closes [#2462](https://github.com/corekraft/kore/issues/2462)
* **harness:** lanes sync creates no spec parent or filtered issue ([#2382](https://github.com/corekraft/kore/issues/2382)) ([1f6e0a7](https://github.com/corekraft/kore/commit/1f6e0a70ce9c4599635b06c45d41467e37e03f41))
* **harness:** only a scheduled ledger poll writes the freshness stamp ([#2469](https://github.com/corekraft/kore/issues/2469)) ([39c2ff5](https://github.com/corekraft/kore/commit/39c2ff50cfb0278a3ff4da735f7f06745d426448)), closes [#2459](https://github.com/corekraft/kore/issues/2459) [#2408](https://github.com/corekraft/kore/issues/2408)
* **harness:** page the poll's workflow run listing past 200 runs ([#2463](https://github.com/corekraft/kore/issues/2463)) ([be9fc1f](https://github.com/corekraft/kore/commit/be9fc1f39a5707d33dda661fbb9b8436c29d0571))
* **harness:** restore the host-sample write on the hc spawn path ([#2452](https://github.com/corekraft/kore/issues/2452)) ([c9178a9](https://github.com/corekraft/kore/commit/c9178a9983df0ee93d8b9618a2fab00cd7f482c2))
* **harness:** route a brief with no default or no default date one-way ([#2416](https://github.com/corekraft/kore/issues/2416)) ([fd15150](https://github.com/corekraft/kore/commit/fd15150dbf58ec2533ff8038a458bd72c3b8d7de)), closes [#2410](https://github.com/corekraft/kore/issues/2410)
* **ledger:** page the owner-action pull request search past 200 ([#2520](https://github.com/corekraft/kore/issues/2520)) ([4dfc235](https://github.com/corekraft/kore/commit/4dfc23521f5e7c625c90265ff3a95ff5b362ee57))
* **ledger:** page the ready-for-agent search instead of refusing past 100 issues ([#2412](https://github.com/corekraft/kore/issues/2412)) ([52ae065](https://github.com/corekraft/kore/commit/52ae065eaed0959fb7544aa92eacd3979a171c56))
* **scan:** scan a pull request's own commits in the secret history pass ([#2141](https://github.com/corekraft/kore/issues/2141)) ([5311602](https://github.com/corekraft/kore/commit/5311602d11c1ccfc5567b5acf22573605a5cf3ab))


### Documentation

* **agents:** add the judge-evidence change-evidence line to Changes, audited ([#2403](https://github.com/corekraft/kore/issues/2403)) ([7b3e0cc](https://github.com/corekraft/kore/commit/7b3e0cce4e92763de95e1d849a29d217019c7813))
* **agents:** document the contract-test convention between products ([#2409](https://github.com/corekraft/kore/issues/2409)) ([4f024e5](https://github.com/corekraft/kore/commit/4f024e5f010ae29bd866cd4768ead345a649f0a5)), closes [#2172](https://github.com/corekraft/kore/issues/2172)
* **decisions:** classify ADR 0197 to factory ([#2470](https://github.com/corekraft/kore/issues/2470)) ([3b688b0](https://github.com/corekraft/kore/commit/3b688b015452cec892942f06f8820030624f971b)), closes [#2314](https://github.com/corekraft/kore/issues/2314)
* **decisions:** classify every ADR to a domain or platform ([#2372](https://github.com/corekraft/kore/issues/2372)) ([6d939b4](https://github.com/corekraft/kore/commit/6d939b45552806540b062b9799703fb391e14c0c))
* **domains:** add the app flags charter, capabilities and glossary ([#2497](https://github.com/corekraft/kore/issues/2497)) ([a2ac512](https://github.com/corekraft/kore/commit/a2ac5121542ce93f47e81e8718cb406f4c92de6e))
* **domains:** add the app release pipeline charter, capabilities and glossary ([#2501](https://github.com/corekraft/kore/issues/2501)) ([9b926d1](https://github.com/corekraft/kore/commit/9b926d1bbbb9e3d5e56e8facec2740448cde3c9e))
* **domains:** add the database change safety charter, capabilities and glossary ([#2507](https://github.com/corekraft/kore/issues/2507)) ([f2862cf](https://github.com/corekraft/kore/commit/f2862cfb8445f0faeeed1793ec423b0237ee903b))
* **domains:** add the kore cli charter, capabilities and glossary ([#2523](https://github.com/corekraft/kore/issues/2523)) ([bba915f](https://github.com/corekraft/kore/commit/bba915f433a80230de90a187cb3e15e0d6f2e682))
* **domains:** add the mesh and network security charter, capabilities and glossary ([#2510](https://github.com/corekraft/kore/issues/2510)) ([b3d9f21](https://github.com/corekraft/kore/commit/b3d9f21c0a20d7d8fd9d844497eaf962dded79f6))
* **domains:** add the platform releases charter, capabilities and glossary ([#2530](https://github.com/corekraft/kore/issues/2530)) ([f317242](https://github.com/corekraft/kore/commit/f317242e044c535a58080168eba0568d995a0341))
* **domains:** add the signals and alerts charter, capabilities and glossary ([#2546](https://github.com/corekraft/kore/issues/2546)) ([7119d70](https://github.com/corekraft/kore/commit/7119d707ba1f0f760b348b77697ee8d88b227ba0))
* **plans:** freeze plan 18's flow baseline for the 14 days to 2026-11-28 ([#2392](https://github.com/corekraft/kore/issues/2392)) ([e5c9c8d](https://github.com/corekraft/kore/commit/e5c9c8d64dd54981432c86e3395b69a89c2ae497)), closes [#2165](https://github.com/corekraft/kore/issues/2165)
* **plans:** reconcile plan 18 with delivered work ([#2388](https://github.com/corekraft/kore/issues/2388)) ([d30eb98](https://github.com/corekraft/kore/commit/d30eb98d1a963497c1d343e5a4df956c442111a8))
* **plans:** reconcile plan 18 with delivered work ([#2401](https://github.com/corekraft/kore/issues/2401)) ([e7634e7](https://github.com/corekraft/kore/commit/e7634e78dd9f86849a1610dfea203546cb7817d9))
* **plans:** reconcile plan 18 with delivered work ([#2415](https://github.com/corekraft/kore/issues/2415)) ([bfd58dd](https://github.com/corekraft/kore/commit/bfd58dd5efb43c9fee0445b208e779ab13bd9e21))
* **plans:** reconcile plan 18 with delivered work ([#2425](https://github.com/corekraft/kore/issues/2425)) ([dc317fc](https://github.com/corekraft/kore/commit/dc317fc5592ced27551e7b6d148a4a44adbdd51a))
* **plans:** reconcile plan 18 with delivered work ([#2453](https://github.com/corekraft/kore/issues/2453)) ([16feeb8](https://github.com/corekraft/kore/commit/16feeb87dfc326c8a76e3d9727203cd0821d7339))
* **plans:** reconcile plan 18 with delivered work ([#2474](https://github.com/corekraft/kore/issues/2474)) ([6f4865c](https://github.com/corekraft/kore/commit/6f4865cb9c4c45f45fea87f6fcc73b84c81fb6d7))
* **plans:** reconcile plan 18 with delivered work ([#2487](https://github.com/corekraft/kore/issues/2487)) ([80111db](https://github.com/corekraft/kore/commit/80111dbad558d6debd2bbf4751a56b76e9607f84))
* **plans:** reconcile plan 18 with delivered work ([#2500](https://github.com/corekraft/kore/issues/2500)) ([9f99bdb](https://github.com/corekraft/kore/commit/9f99bdbed85f4a4cefecfd3b03d2312cf73c5ddf))
* **plans:** reconcile plan 18 with delivered work ([#2508](https://github.com/corekraft/kore/issues/2508)) ([47be6ac](https://github.com/corekraft/kore/commit/47be6ac5214f6dd99893bab56eea2ecc38ce2a20))
* **plans:** reconcile plan 18 with delivered work ([#2521](https://github.com/corekraft/kore/issues/2521)) ([db7ebd0](https://github.com/corekraft/kore/commit/db7ebd0e17c65bfccd004f654e8c7ba4906bd885))
* **plans:** reconcile plan 18 with delivered work ([#2547](https://github.com/corekraft/kore/issues/2547)) ([f44a9ba](https://github.com/corekraft/kore/commit/f44a9ba3f81069fa1f34016b1f49b2f97ff6ccb8))
* **plans:** reconcile plans 11, 12 and 14 with delivered work ([#2364](https://github.com/corekraft/kore/issues/2364)) ([b8c1ee9](https://github.com/corekraft/kore/commit/b8c1ee963d25874f857e89f64c998e34e8d8cd79))
* **tracker:** record the shape and Files backfill on open tickets ([#2515](https://github.com/corekraft/kore/issues/2515)) ([2bb716f](https://github.com/corekraft/kore/commit/2bb716f0574d615e1ce0bf995824623e637c0ac9))

## [0.33.0](https://github.com/corekraft/kore/compare/v0.32.0...v0.33.0) (2026-11-29)


### Features

* **adr:** find an ADR's path by number across both decision folders ([#2347](https://github.com/corekraft/kore/issues/2347)) ([27e20bc](https://github.com/corekraft/kore/commit/27e20bce115b0a630f9aaaddc52e86367af3faa0)), closes [#2307](https://github.com/corekraft/kore/issues/2307)
* **decision:** add the decision brief markers, verdict and ledger events ([#2345](https://github.com/corekraft/kore/issues/2345)) ([d39ecc4](https://github.com/corekraft/kore/commit/d39ecc484b851e1ac2b97952c4400f92b51345af))
* **decision:** parse a decision brief into its typed fields or the missing ones ([#2363](https://github.com/corekraft/kore/issues/2363)) ([96754dd](https://github.com/corekraft/kore/commit/96754ddfb16b4b48811bab05742badf375d00aa0))
* **decision:** splice a marked block of an issue body and write it back checked ([#2358](https://github.com/corekraft/kore/issues/2358)) ([44a29ef](https://github.com/corekraft/kore/commit/44a29efe4ee2fc679b8c2f65ff007d1e144d1cab))
* **flow:** add the slot wait as a pure flow function ([#2346](https://github.com/corekraft/kore/issues/2346)) ([5406980](https://github.com/corekraft/kore/commit/5406980f6f8c6f602147b6cee2fb9b5925a320c3))
* **flow:** detect reverted pull requests from merged revert commits ([#2359](https://github.com/corekraft/kore/issues/2359)) ([83f53c7](https://github.com/corekraft/kore/commit/83f53c7811165fe325d968971ed9bb8207b574e7))
* **flow:** read each capability's listed items and status through the kb reader ([#2369](https://github.com/corekraft/kore/issues/2369)) ([cc8957b](https://github.com/corekraft/kore/commit/cc8957be8e0045e604e39a351f642bfeed360777))
* **flow:** read proof-to-activation spans per environment ([#2164](https://github.com/corekraft/kore/issues/2164)) ([#2367](https://github.com/corekraft/kore/issues/2367)) ([f8045c1](https://github.com/corekraft/kore/commit/f8045c196b15ab99e56bea72ddfb873f57b15300))
* **harness:** add the owner decision wait as a pure flow function ([#2323](https://github.com/corekraft/kore/issues/2323)) ([06fe5e7](https://github.com/corekraft/kore/commit/06fe5e7de3a223f7fd55c09c79af0cdf425cc907))
* **harness:** pr check warns about missing or stale change evidence ([#2365](https://github.com/corekraft/kore/issues/2365)) ([d18ad6d](https://github.com/corekraft/kore/commit/d18ad6d3fda27dbe431ed10dae8be978b495309b))
* **harness:** pr evidence posts the kore/evidence status with a digest of the section ([#2348](https://github.com/corekraft/kore/issues/2348)) ([b2a0b21](https://github.com/corekraft/kore/commit/b2a0b2156a61c9fa6bc5165eba7008ae4a9fd099))
* **harness:** pr open runs pr evidence after it opens the PR ([#2360](https://github.com/corekraft/kore/issues/2360)) ([6fa790d](https://github.com/corekraft/kore/commit/6fa790de5fee3dfacad219c31058c0720d432aa6))
* **harness:** record issue.ready once per readiness in the poll ([#2324](https://github.com/corekraft/kore/issues/2324)) ([96691cd](https://github.com/corekraft/kore/commit/96691cddab7ad82bc2d96eab8296db60b04857ad))
* **harness:** treat issue forms as developer tooling in the judge precheck ([#2327](https://github.com/corekraft/kore/issues/2327)) ([1f84cc8](https://github.com/corekraft/kore/commit/1f84cc857ccb7446acb09ebe3fde416c9382a314))
* **harness:** wire lanes sync to the planner with --dry-run and --json ([#2340](https://github.com/corekraft/kore/issues/2340)) ([b5d542e](https://github.com/corekraft/kore/commit/b5d542e7df86bbcf4fc4c25b62d29c170faaf7bf))
* **kb:** read domain charter and capability front matter into typed records ([#2343](https://github.com/corekraft/kore/issues/2343)) ([f2529b6](https://github.com/corekraft/kore/commit/f2529b640a3b5dd616fb91bc3a5700c81110db7a))
* **ledger:** classify the owner's untagged replies on decision issues ([#2356](https://github.com/corekraft/kore/issues/2356)) ([80b89fa](https://github.com/corekraft/kore/commit/80b89fa660c960fe03247b66713eba3f11798da1))
* **plan:** read the graph's issues and blocked-by links from GitHub ([#2342](https://github.com/corekraft/kore/issues/2342)) ([76bf825](https://github.com/corekraft/kore/commit/76bf825cee1ed673d12e571c7a783d0274c4fd41)), closes [#2190](https://github.com/corekraft/kore/issues/2190)
* **platform:** compose each suborg's internal wildcard ListenerSet and certificate ([#2135](https://github.com/corekraft/kore/issues/2135)) ([6eb1ab3](https://github.com/corekraft/kore/commit/6eb1ab399af9724608263fd8bc487339353e9897))
* **proof:** compare the flag-off render and build the rehearsal record ([#2350](https://github.com/corekraft/kore/issues/2350)) ([e6b22e5](https://github.com/corekraft/kore/commit/e6b22e5e224e4f6eb950d96141e9ef75f09944c8))
* **queue:** add the unblock counter's signature and a stub ([#2344](https://github.com/corekraft/kore/issues/2344)) ([4161c6c](https://github.com/corekraft/kore/commit/4161c6cc54312a4d2edcb4ddfa9cd446519ecf6b))
* **queue:** list a lane's ready items in priority order ([#2361](https://github.com/corekraft/kore/issues/2361)) ([665008a](https://github.com/corekraft/kore/commit/665008aafb8ce915fc86a79218bd12283f5dc1b7))
* **tracker:** file owner decisions through a decision brief issue form ([#2326](https://github.com/corekraft/kore/issues/2326)) ([eec9c87](https://github.com/corekraft/kore/commit/eec9c87af32a2bf2c911f04091c349700114237a))


### Bug fixes

* **hosts:** name a missing controller kubeconfig instead of an undeployed registry ([#2121](https://github.com/corekraft/kore/issues/2121)) ([6aaf14a](https://github.com/corekraft/kore/commit/6aaf14aca15b773ca1500bc0ed1a9f0a951f2109))


### Documentation

* **domains:** add the context map with slugs, dormant domains and platform owns ([#2328](https://github.com/corekraft/kore/issues/2328)) ([52b5d61](https://github.com/corekraft/kore/commit/52b5d61d20d1838a79b676a79749b57394deffd2))
* **plans:** reconcile plan 18 with delivered work ([#2355](https://github.com/corekraft/kore/issues/2355)) ([f471055](https://github.com/corekraft/kore/commit/f471055e6b843c187ffcb6faffba7b2797a2cf31))
* **plans:** settle plan 18's measurement and pull request evidence ([#2152](https://github.com/corekraft/kore/issues/2152)) ([42890f2](https://github.com/corekraft/kore/commit/42890f2e1e91c31d87e4f246eee4511d229eb334))

## [0.32.0](https://github.com/corekraft/kore/compare/v0.31.0...v0.32.0) (2026-11-29)


### Features

* **config:** refuse a requires edge that can never bind where the required flag does not apply ([#2097](https://github.com/corekraft/kore/issues/2097)) ([594a3b2](https://github.com/corekraft/kore/commit/594a3b2e1b1c91bca62f4f6304c299733e64184d)), closes [#2055](https://github.com/corekraft/kore/issues/2055)
* **harness:** plan lanes sync as a pure add-only and close-only planner ([#2325](https://github.com/corekraft/kore/issues/2325)) ([e3596bb](https://github.com/corekraft/kore/commit/e3596bbdcc88b49ecc4e762827fa5d097ef1745c))
* **harness:** pr evidence writes the Run part of a pull request's Evidence section ([#2320](https://github.com/corekraft/kore/issues/2320)) ([b1aad37](https://github.com/corekraft/kore/commit/b1aad37281edb53c0b45bfe20abdbb79afd857b5))
* **harness:** record a label removal as issue.unlabelled from the github poll ([#2319](https://github.com/corekraft/kore/issues/2319)) ([2130a3e](https://github.com/corekraft/kore/commit/2130a3eecf5172c22710aa960c23adeff986e709)), closes [#2159](https://github.com/corekraft/kore/issues/2159)
* **harness:** retire a soaked feature flag through flag retire ([#2093](https://github.com/corekraft/kore/issues/2093)) ([23a206f](https://github.com/corekraft/kore/commit/23a206fb87205376af8fe98f70125c8ee568c021))
* **harness:** stop a writer at its token handoff point behind writer-token-budget ([#2129](https://github.com/corekraft/kore/issues/2129)) ([f0b82d9](https://github.com/corekraft/kore/commit/f0b82d94c358f40276550480c8181b2e190267f5))
* **observability:** alert on vps node disk and volume fill, notify-only, and record free space ([#2006](https://github.com/corekraft/kore/issues/2006)) ([e86d5cf](https://github.com/corekraft/kore/commit/e86d5cf6f263369ea4217cf460a483864ada9728))
* **plan:** build the work graph from issues ([#2329](https://github.com/corekraft/kore/issues/2329)) ([d996b45](https://github.com/corekraft/kore/commit/d996b4562d6b5f954e68ab177a64216c2d54c976))
* **platform:** bind each app record's images to its repository behind suborg-image-policy ([#2099](https://github.com/corekraft/kore/issues/2099)) ([2d87277](https://github.com/corekraft/kore/commit/2d8727731d6a0a1a7d1ed12908e12ac2bdba60fc))
* **platform:** give each foreign name its own HTTP-01 certificate behind acme-dns01 ([#2098](https://github.com/corekraft/kore/issues/2098)) ([fa0527b](https://github.com/corekraft/kore/commit/fa0527b3e3f944f894789fe3469a0316c3908718))
* **platform:** publish the backup target kind and each service's data fact ([#2095](https://github.com/corekraft/kore/issues/2095)) ([f70f095](https://github.com/corekraft/kore/commit/f70f095b41e81c1e8e8b5ee86ae8f8c61f4e9334))
* **platform:** put the data-plane scrape bypass behind its own flag ([#2127](https://github.com/corekraft/kore/issues/2127)) ([413bb53](https://github.com/corekraft/kore/commit/413bb534d703c12529f2cd05fe8be0ffbf4c6d69)), closes [#2118](https://github.com/corekraft/kore/issues/2118) [#1514](https://github.com/corekraft/kore/issues/1514)
* **secrets:** roll the external-dns Deployment when its token changes ([#2084](https://github.com/corekraft/kore/issues/2084)) ([7193870](https://github.com/corekraft/kore/commit/71938705d916cc7ab7264f749ce6f9cf887b7fac))
* **vps:** k3s upgrades run only in the maintenance window, behind a flag, after a snapshot ([#2136](https://github.com/corekraft/kore/issues/2136)) ([4b4b7ba](https://github.com/corekraft/kore/commit/4b4b7baaf6e7693b446bc830fdfb3104d2b9496a))
* **vps:** write the kubelet reserves into the k3s config behind k3s-kubelet-reserves ([#2124](https://github.com/corekraft/kore/issues/2124)) ([8b796dd](https://github.com/corekraft/kore/commit/8b796dd56a62376c41617793314f6ce4d1458cf8))


### Documentation

* **agents:** adopt the factory agents and their rules ([#1983](https://github.com/corekraft/kore/issues/1983)) ([71f79bf](https://github.com/corekraft/kore/commit/71f79bf867ed04d57aa3cfcd9078954eb639cdf0))
* **decisions:** accept ADRs 0190 to 0195 for plan 18 ([#2236](https://github.com/corekraft/kore/issues/2236)) ([b3d217a](https://github.com/corekraft/kore/commit/b3d217a0527266259cda15dab6cb8ccc7e6b139e)), closes [#1923](https://github.com/corekraft/kore/issues/1923)
* **ideas:** link the data-plane flag ideas to their GitHub issues ([#2118](https://github.com/corekraft/kore/issues/2118)) ([#2139](https://github.com/corekraft/kore/issues/2139)) ([80fe2c2](https://github.com/corekraft/kore/commit/80fe2c2829bd42668610c32f47278876d35a88aa))
* **ideas:** record the confirmed outcome of idea 0097 ([#2143](https://github.com/corekraft/kore/issues/2143)) ([c582b3d](https://github.com/corekraft/kore/commit/c582b3de4e3ecc692407623dc45511defb154a99))
* **ideas:** record the confirmed outcomes of ideas 0095 and 0096 ([#2118](https://github.com/corekraft/kore/issues/2118)) ([#2146](https://github.com/corekraft/kore/issues/2146)) ([335f05e](https://github.com/corekraft/kore/commit/335f05e32757d29135b6e568504c716acb5b494b))
* **ideas:** record the platform-sync-window and release-recovery-argocd-refusal proofs ([#2126](https://github.com/corekraft/kore/issues/2126)) ([7b2438d](https://github.com/corekraft/kore/commit/7b2438d1b7799cb1f42dc8c47c5af168781a3d14))
* **plans:** grill plan 18 step 2, the decision pipeline ([#2183](https://github.com/corekraft/kore/issues/2183)) ([842dde8](https://github.com/corekraft/kore/commit/842dde86b05847edcd1519380c8e86a6e4c937f9))
* **plans:** keep outcome for what closes an idea and keep the ci check required ([#2237](https://github.com/corekraft/kore/issues/2237)) ([0bb181a](https://github.com/corekraft/kore/commit/0bb181ac236016753fedf6f5ba009ef5ba369a98))
* **plans:** propose product lanes, a decision pipeline and per-domain documents ([#2130](https://github.com/corekraft/kore/issues/2130)) ([afd2409](https://github.com/corekraft/kore/commit/afd24095a536f44b474c378787f0c13c772a9e49))
* **plans:** settle plan 18 steps 4 and 5 for the domains topic ([#2155](https://github.com/corekraft/kore/issues/2155)) ([d18606b](https://github.com/corekraft/kore/commit/d18606b6ea31b9a90036dee6e6f6338d4fa31b06))
* **plans:** settle plan 18's dependency-shaped work and product lanes running ([#2153](https://github.com/corekraft/kore/issues/2153)) ([55be1b7](https://github.com/corekraft/kore/commit/55be1b78dad42873fc227fb4bd74e97dfa5791b8))
* **tracker:** define shape labels, the Files section and edge:hot-file ([#2322](https://github.com/corekraft/kore/issues/2322)) ([ddf5cc4](https://github.com/corekraft/kore/commit/ddf5cc4895c322809ff98c833d54ba2673930ada)), closes [#2168](https://github.com/corekraft/kore/issues/2168)

## [0.31.0](https://github.com/corekraft/kore/compare/v0.30.0...v0.31.0) (2026-11-28)


### Features

* **hosts:** raise the agents VM inotify limits through the agents role ([#2025](https://github.com/corekraft/kore/issues/2025)) ([573a760](https://github.com/corekraft/kore/commit/573a760cf2bda394a6a90a20a34b55bc1d559836))
* **images:** turn registry-revert-keep on in local after its live proof ([#2114](https://github.com/corekraft/kore/issues/2114)) ([3362635](https://github.com/corekraft/kore/commit/3362635fa749fbfbed51a041705006ac3a5a61aa))
* **platform:** log the apiserver readiness wait when it passes ([#2017](https://github.com/corekraft/kore/issues/2017)) ([fde8645](https://github.com/corekraft/kore/commit/fde864548879b820fc92b6e60dfcd423dc801a2c)), closes [#2011](https://github.com/corekraft/kore/issues/2011)
* **platform:** wait for the Keycloak rollout to settle before applying the portal behind a flag ([#2040](https://github.com/corekraft/kore/issues/2040)) ([6b0a5d7](https://github.com/corekraft/kore/commit/6b0a5d75d3b8efeec88804ec98378a5d8261dfe4))


### Bug fixes

* **harness:** bring the guardrail spec and its note in step with the enforced vps-flag-proof ([#2119](https://github.com/corekraft/kore/issues/2119)) ([4f17040](https://github.com/corekraft/kore/commit/4f170400938eb21faad3fb373ca3d0eff93a99b7))
* **images:** restart the registry proxy when its certificate gains the name ([#1925](https://github.com/corekraft/kore/issues/1925)) ([35b3a06](https://github.com/corekraft/kore/commit/35b3a064c31c22ea6aae414305118c05c21a0823))
* **platform:** bypass ambient inbound capture on the data-plane scrape ([#2041](https://github.com/corekraft/kore/issues/2041)) ([3c4e43d](https://github.com/corekraft/kore/commit/3c4e43d1ef94dde6737e404faf6cd493daaa9711)), closes [#1514](https://github.com/corekraft/kore/issues/1514)

## [0.30.0](https://github.com/corekraft/kore/compare/v0.29.0...v0.30.0) (2026-11-28)


### Features

* **backup:** add the controller prune and the write-only backup credential ([#2087](https://github.com/corekraft/kore/issues/2087)) ([f9c826d](https://github.com/corekraft/kore/commit/f9c826d4342dba13e2fbf25f7c5698c64a65909d))
* **hosts:** install the pinned bd on the agents VM through the agents role ([#2109](https://github.com/corekraft/kore/issues/2109)) ([6897088](https://github.com/corekraft/kore/commit/68970886c9a5075315c7631d0eb6f9a0ed3421c2))
* **hosts:** keep bd usage metrics off on the agents VM ([#2110](https://github.com/corekraft/kore/issues/2110)) ([da5a06c](https://github.com/corekraft/kore/commit/da5a06cc3c19ab966c3bb70d207e89d6b01dc240))
* **platform:** claim a hostname by its label and refuse a full name under the platform domain ([#2091](https://github.com/corekraft/kore/issues/2091)) ([ff1f1fa](https://github.com/corekraft/kore/commit/ff1f1fa50537f99a360b597bad4c3fdde982eedd))
* **platform:** give each suborg its own secret store behind suborg-secret-store ([#2090](https://github.com/corekraft/kore/issues/2090)) ([756c812](https://github.com/corekraft/kore/commit/756c8126640ac3a7e31103010df8a2931d95d0c8))
* **platform:** name every missing vps prerequisite before platform up changes anything ([#2085](https://github.com/corekraft/kore/issues/2085)) ([0c640bc](https://github.com/corekraft/kore/commit/0c640bce640a3bb8273dc7037b93519c84b7095e))
* **platform:** run the golden-path migration as an Argo PreSync hook ([#2074](https://github.com/corekraft/kore/issues/2074)) ([3dc1520](https://github.com/corekraft/kore/commit/3dc1520ecf02e7355b43a6fbd7834bbb1c665efd))
* **vps:** install the registry CA on the k3s node from its Secret, with no by-hand export ([#2094](https://github.com/corekraft/kore/issues/2094)) ([6c191ec](https://github.com/corekraft/kore/commit/6c191ecbc685e8b35157d73a23c0a3ebaa3151a3)), closes [#1505](https://github.com/corekraft/kore/issues/1505)

## [0.29.0](https://github.com/corekraft/kore/compare/v0.28.0...v0.29.0) (2026-11-25)


### Features

* **config:** add a service's database entry with an opt-in backup ([#2078](https://github.com/corekraft/kore/issues/2078)) ([d922152](https://github.com/corekraft/kore/commit/d92215203aebbf1c211515fb076928933340652d))
* **config:** declare the backup flags and the typed backup target, and validate them ([#2069](https://github.com/corekraft/kore/issues/2069)) ([675a8cc](https://github.com/corekraft/kore/commit/675a8ccabe4a38041b16b826f122408bdb5bbb5f))
* **harness:** audit true vps flags for a live-run outcome in audit mode ([#2081](https://github.com/corekraft/kore/issues/2081)) ([af227c3](https://github.com/corekraft/kore/commit/af227c3e07e76993c55b3dbaeb4d9721dcbd37c7))
* **harness:** refuse an owner waiver as proof in a production environment ([#2076](https://github.com/corekraft/kore/issues/2076)) ([83c4ce4](https://github.com/corekraft/kore/commit/83c4ce4a4541cfcfb339cd4fa2bdad8beba17694))
* **harness:** report an environment's flag progress and the next flag to prove ([#2080](https://github.com/corekraft/kore/issues/2080)) ([a3a4f16](https://github.com/corekraft/kore/commit/a3a4f16df9294dd306f214763efba9c2ab215f2e))
* **images:** keep the digests a revert needs when pruning registry tags ([#2063](https://github.com/corekraft/kore/issues/2063)) ([d8bd81a](https://github.com/corekraft/kore/commit/d8bd81a020f0067d17ed474904729c01fec63615))
* **platform:** declare a DDL and a DML database role behind database-role-split ([#2082](https://github.com/corekraft/kore/issues/2082)) ([ca3d887](https://github.com/corekraft/kore/commit/ca3d8878042f636dce1a021546faf094fc540d45))
* **platform:** deploy OpenBao on vps as a pinned platform component behind the openbao flag ([#2060](https://github.com/corekraft/kore/issues/2060)) ([6192f02](https://github.com/corekraft/kore/commit/6192f0284240b64fe2df5d5a16be647ffa05e408))
* **platform:** give each suborg an Argo CD AppProject behind suborg-delivery-project ([#2083](https://github.com/corekraft/kore/issues/2083)) ([55cbfe7](https://github.com/corekraft/kore/commit/55cbfe74f6c127b4251b5de4e203d3c5e8718d5b))
* **platform:** give the organization api an internal zone beside its zone ([#2073](https://github.com/corekraft/kore/issues/2073)) ([38a0831](https://github.com/corekraft/kore/commit/38a08316f4db9aa4b681e593dbfae98ee29ea7a2)), closes [#1629](https://github.com/corekraft/kore/issues/1629)
* **platform:** read the platform domain's registration expiry behind domain-expiry-alert ([#2064](https://github.com/corekraft/kore/issues/2064)) ([c0c05f4](https://github.com/corekraft/kore/commit/c0c05f4c0eb57641d27172e788cbf1495692243e))
* **platform:** record a platform rollout and check it for drift ([#2059](https://github.com/corekraft/kore/issues/2059)) ([ed2f42a](https://github.com/corekraft/kore/commit/ed2f42afcd08b1833d8921c61646c8b02460453c))
* **platform:** scrape external-dns metrics through pod annotations while its flag is on ([#2075](https://github.com/corekraft/kore/issues/2075)) ([279ae10](https://github.com/corekraft/kore/commit/279ae10632c148695c48dfb7b85841adae1eff7d))
* **platform:** turn a suborg grant into policy behind suborg-tenancy ([#2079](https://github.com/corekraft/kore/issues/2079)) ([095453c](https://github.com/corekraft/kore/commit/095453cc28ab25e13ca9045e6c264ce10813fd59))
* **policy:** audit PVCs CloudNativePG does not own behind a flag ([#2043](https://github.com/corekraft/kore/issues/2043)) ([0f64f33](https://github.com/corekraft/kore/commit/0f64f3370b3521166d1ad9160310db6f9eb31ece)), closes [#1666](https://github.com/corekraft/kore/issues/1666)


### Bug fixes

* **config:** fail validation when the vps k3s pin and overlay disagree ([#1961](https://github.com/corekraft/kore/issues/1961)) ([178effa](https://github.com/corekraft/kore/commit/178effa0e8626b12f104ddfb0dfebbe60043ec00)), closes [#1499](https://github.com/corekraft/kore/issues/1499)
* **harness:** judge the test budget on the commit's own unit report ([#2065](https://github.com/corekraft/kore/issues/2065)) ([07b0897](https://github.com/corekraft/kore/commit/07b08972e1b58a0c18319f13dad73cae843946f6)), closes [#2062](https://github.com/corekraft/kore/issues/2062)
* **platform:** regenerate the suborg-tenancy golden for the databases field ([#2086](https://github.com/corekraft/kore/issues/2086)) ([eed31f2](https://github.com/corekraft/kore/commit/eed31f2c961c5bd8cb1c74dbed25ed53fb64eae3)), closes [#1552](https://github.com/corekraft/kore/issues/1552)
* **platform:** render the platform XRD schemas in Crossplane and check they are rendered ([#2072](https://github.com/corekraft/kore/issues/2072)) ([6bd9f55](https://github.com/corekraft/kore/commit/6bd9f556446ae5bff7f1bac7ebd889770dd23520))
* **platform:** set the internal domain in the features-on XRD render test ([#2077](https://github.com/corekraft/kore/issues/2077)) ([2fc9389](https://github.com/corekraft/kore/commit/2fc93890a6cd33ee63bf53d532b2d428fa885b70)), closes [#2047](https://github.com/corekraft/kore/issues/2047)

## [0.28.0](https://github.com/corekraft/kore/compare/v0.27.0...v0.28.0) (2026-11-24)


### Features

* **config:** declare each flag's requires in the flag manifest ([#2024](https://github.com/corekraft/kore/issues/2024)) ([8b3f505](https://github.com/corekraft/kore/commit/8b3f505f00d03452aecf720904851e54899f6216))
* **harness:** check hostname claims through kore validate in the judge precheck ([#2016](https://github.com/corekraft/kore/issues/2016)) ([fecca0e](https://github.com/corekraft/kore/commit/fecca0e8e3db61f0dc5804c40c7f42d1abd44939))
* **image-policy:** trust the v0.27.0 release signer for the template policy in local ([#2036](https://github.com/corekraft/kore/issues/2036)) ([7fedd2d](https://github.com/corekraft/kore/commit/7fedd2de31749653edcfd6e6126624e71834b713))
* **platform:** add an HTTP-01 solver to the ACME issuers behind acme-issuers ([#2030](https://github.com/corekraft/kore/issues/2030)) ([d517fbb](https://github.com/corekraft/kore/commit/d517fbb020343201b07b0704fa9ecccb3e6e7339))
* **platform:** add the owner-steps wizard for the Cloudflare account ([#2048](https://github.com/corekraft/kore/issues/2048)) ([cc9b73e](https://github.com/corekraft/kore/commit/cc9b73ef25d25afeb9ea663681b033c274ed4585)), closes [#1621](https://github.com/corekraft/kore/issues/1621)
* **platform:** add the per-rollout soak and refuse a contract step inside it ([#2056](https://github.com/corekraft/kore/issues/2056)) ([2fd52a0](https://github.com/corekraft/kore/commit/2fd52a0f2d125c7895c3a0b3e6a23bfd1762a942))
* **platform:** alert on external-dns sync errors and certificates behind their flags ([#2026](https://github.com/corekraft/kore/issues/2026)) ([53c2c24](https://github.com/corekraft/kore/commit/53c2c2460e83a1c3008814c727f098ef2df941cf))
* **platform:** create each suborg's namespace and quota from the Organization composition ([#2032](https://github.com/corekraft/kore/issues/2032)) ([613733e](https://github.com/corekraft/kore/commit/613733e1f9e2fd08338e031180934606787ee1ba)), closes [#1550](https://github.com/corekraft/kore/issues/1550)
* **platform:** deliver the release digest behind the app-delivery flag ([#2015](https://github.com/corekraft/kore/issues/2015)) ([80eeabb](https://github.com/corekraft/kore/commit/80eeabb569df835958ad505c53579f6c0a803323)), closes [#1569](https://github.com/corekraft/kore/issues/1569)
* **platform:** give each service a Service and a ServiceAccount named after it ([#2038](https://github.com/corekraft/kore/issues/2038)) ([4f83297](https://github.com/corekraft/kore/commit/4f832972c38a8505f92d8d74cf9198e5b1b40265))
* **platform:** give the data path Guaranteed QoS behind a flag ([#2042](https://github.com/corekraft/kore/issues/2042)) ([5e7315d](https://github.com/corekraft/kore/commit/5e7315d7cc99938c584a8381fa9554ad18bca6fa))
* **platform:** give the data path one kore-owned PriorityClass behind a flag ([#2057](https://github.com/corekraft/kore/issues/2057)) ([5f63b87](https://github.com/corekraft/kore/commit/5f63b876e8e7724ac6b71ed82e72d54dc6cad959))
* **platform:** issue per-suborg wildcard certificates behind acme-dns01 ([#2034](https://github.com/corekraft/kore/issues/2034)) ([3b548df](https://github.com/corekraft/kore/commit/3b548df4996d0a7958ff33f019304d6a0f43ef2c))
* **platform:** judge a record's worst-case surge against its suborg quota behind app-sizing ([#2033](https://github.com/corekraft/kore/issues/2033)) ([3eb2758](https://github.com/corekraft/kore/commit/3eb2758ae53acaf60d93ce04c80216dd8b3f722c))
* **platform:** prove external-dns in local through an opt-in live test ([#2014](https://github.com/corekraft/kore/issues/2014)) ([1f0b376](https://github.com/corekraft/kore/commit/1f0b376d466046a3ea449c6d426c3b0b56557ec9))
* **platform:** refuse a record that does not fit its suborg, grant or capacity ([#2013](https://github.com/corekraft/kore/issues/2013)) ([6f9a09b](https://github.com/corekraft/kore/commit/6f9a09ba87c3914b3a5d84f68e58981bdaceaeb4))
* **platform:** subtract the platform's pod requests from allocatable in the capacity verdict ([#2058](https://github.com/corekraft/kore/issues/2058)) ([7627d2c](https://github.com/corekraft/kore/commit/7627d2c15aea29e57616243e600ca45622b8f6a7))
* **platform:** uninstall a turned-off flag's leftover release with consent ([#1958](https://github.com/corekraft/kore/issues/1958)) ([94c13ad](https://github.com/corekraft/kore/commit/94c13ad7d1b99f7df0dba61c90c87edd1451e6f2)), closes [#1498](https://github.com/corekraft/kore/issues/1498)
* **vps:** place the OpenBao static seal key through the openbao role ([#2046](https://github.com/corekraft/kore/issues/2046)) ([5b490a9](https://github.com/corekraft/kore/commit/5b490a931f32d8aac858164c58f17129c5dee699))


### Refactoring

* **config:** delete the hardcoded flag dependency check now the manifest holds its edges ([#2029](https://github.com/corekraft/kore/issues/2029)) ([0d454aa](https://github.com/corekraft/kore/commit/0d454aa4fa56b9db63800772d554e52ebca19f8f))


### Documentation

* **plans:** confirm template image admission in the plan 15 outcome record ([#2035](https://github.com/corekraft/kore/issues/2035)) ([75b913c](https://github.com/corekraft/kore/commit/75b913c02a44900675cc4d45a5bc01376552272b))

## [0.27.0](https://github.com/corekraft/kore/compare/v0.26.0...v0.27.0) (2026-11-24)


### Features

* **config:** declare each flag's kind and environments in a flag manifest ([#1932](https://github.com/corekraft/kore/issues/1932)) ([3d7e05c](https://github.com/corekraft/kore/commit/3d7e05ced191651968de9eec2f3bcdc4fee33fa5))
* **config:** mark the flags that do not apply to vps in the flag manifest ([#2000](https://github.com/corekraft/kore/issues/2000)) ([0a2e3a5](https://github.com/corekraft/kore/commit/0a2e3a584b491f22b3f8dec308ee9cc04c34de0c))
* **harness:** warn when a write names the platform domain, in audit mode ([#1995](https://github.com/corekraft/kore/issues/1995)) ([f4efc9c](https://github.com/corekraft/kore/commit/f4efc9c052009e0af62c1e63446c6eb440fc4f56))
* **platform:** add acme-dns01 behind a dark flag for Let's Encrypt DNS-01 through Cloudflare ([#2010](https://github.com/corekraft/kore/issues/2010)) ([3b09920](https://github.com/corekraft/kore/commit/3b0992020803fade837ba6e6cd28ed65c17ee662))
* **platform:** add external-dns behind a dark flag for the external Gateway ([#1996](https://github.com/corekraft/kore/issues/1996)) ([f1c6185](https://github.com/corekraft/kore/commit/f1c61858c75332d5fafc0efb108f221596414656))
* **platform:** add the Cloudflare platform zone stack and its runbook ([#1992](https://github.com/corekraft/kore/issues/1992)) ([b582596](https://github.com/corekraft/kore/commit/b582596c2d69359d34b282815748d88bde502370)), closes [#1615](https://github.com/corekraft/kore/issues/1615)
* **platform:** derive the observability service list from the environment's records ([#1999](https://github.com/corekraft/kore/issues/1999)) ([312f195](https://github.com/corekraft/kore/commit/312f195448a088f24b7e1889b895b679856c62aa))
* **platform:** describe suborgs in the Organization API with a required quota ([#1993](https://github.com/corekraft/kore/issues/1993)) ([84cd117](https://github.com/corekraft/kore/commit/84cd117c5318f71cd1cac51130c4846f0adeb38d))
* **platform:** gate controller rollouts on apiserver readiness behind a flag ([#2012](https://github.com/corekraft/kore/issues/2012)) ([a6d69d2](https://github.com/corekraft/kore/commit/a6d69d2f1809192a3e2894452a8bd3dda19c3525))
* **platform:** judge the golden-path workload's rollout on the declared node count ([#2003](https://github.com/corekraft/kore/issues/2003)) ([be02ce9](https://github.com/corekraft/kore/commit/be02ce9c15b0e3f81ceb387ebb3b43e1c64f89d0))
* **platform:** let a Service name a suborg with a name pattern ([#2009](https://github.com/corekraft/kore/issues/2009)) ([ed8738f](https://github.com/corekraft/kore/commit/ed8738f4d9ca41485d2afd44d10d0688e5f0431e)), closes [#2005](https://github.com/corekraft/kore/issues/2005)
* **platform:** limit the external Gateway with one platform-owned policy behind a flag ([#1981](https://github.com/corekraft/kore/issues/1981)) ([ad3ab9a](https://github.com/corekraft/kore/commit/ad3ab9a56577371253f98f063ff5db8fb738f977))
* **platform:** refuse a hostname claim that breaks the claim rules ([#2007](https://github.com/corekraft/kore/issues/2007)) ([75edcfa](https://github.com/corekraft/kore/commit/75edcfa0b4f754a447cd2c275cd58143c17b1487))
* **platform:** validate the app record spec and release files ([#1970](https://github.com/corekraft/kore/issues/1970)) ([38d5c43](https://github.com/corekraft/kore/commit/38d5c43e05dea255280091b33c773aad60c9d489))
* **platform:** write app flag windows append-only behind the window store ([#2001](https://github.com/corekraft/kore/issues/2001)) ([58c1e37](https://github.com/corekraft/kore/commit/58c1e37fc56befb071536ef5523ba1350d801ef3))
* **policy:** audit the workload defaults at admission behind a flag ([#2008](https://github.com/corekraft/kore/issues/2008)) ([ad6e987](https://github.com/corekraft/kore/commit/ad6e987054149335330ddb258b22de890099c029))


### Bug fixes

* **config:** declare platform-keycloak-realm-wait in the flag manifest ([#1997](https://github.com/corekraft/kore/issues/1997)) ([73a3bfd](https://github.com/corekraft/kore/commit/73a3bfd922c0d803b0e760af0cfe3941a7071512)), closes [#1984](https://github.com/corekraft/kore/issues/1984)
* **platform:** wait for the Keycloak realm before applying the portal behind a flag ([#1994](https://github.com/corekraft/kore/issues/1994)) ([d306dd0](https://github.com/corekraft/kore/commit/d306dd0b13c73e8910317189018bbe9d4307f514))
* **release:** sign the golden-path template images in the legacy .sig form ([#1986](https://github.com/corekraft/kore/issues/1986)) ([975fcc8](https://github.com/corekraft/kore/commit/975fcc8743a33b0bd76d4a7f3aefedc792558fbe)), closes [#1884](https://github.com/corekraft/kore/issues/1884)


### Documentation

* **adr:** refine 0077 and 0114 for app flags from platform evidence ([#1966](https://github.com/corekraft/kore/issues/1966)) ([f5409fb](https://github.com/corekraft/kore/commit/f5409fb0d8f52c1ff72a9578c124c3df97e45d52))
* **ideas:** record the drift-listing-mappings and golden-path-signin-after-portal live outcomes ([#1985](https://github.com/corekraft/kore/issues/1985)) ([f20145d](https://github.com/corekraft/kore/commit/f20145d77ff24feb6b8744bc5126023f657278ee))

## [0.26.0](https://github.com/corekraft/kore/compare/v0.25.0...v0.26.0) (2026-11-24)


### Features

* **backup:** add the kore-backup program that dumps, encrypts and stores a database ([#1931](https://github.com/corekraft/kore/issues/1931)) ([472f592](https://github.com/corekraft/kore/commit/472f5927ab45511c49c509510b72830efe744a9f))
* **config:** declare node count, kubelet reserves and committed fraction ([#1928](https://github.com/corekraft/kore/issues/1928)) ([021cf7c](https://github.com/corekraft/kore/commit/021cf7cf01e45ec0031d0336f0a893ac73fa18c0))
* **harness:** add the platform-window outcome source for app flags ([#1949](https://github.com/corekraft/kore/issues/1949)) ([4f913eb](https://github.com/corekraft/kore/commit/4f913eb05081c6ae8b26e179a9cbbb09cde8eb8d))
* **harness:** decide an activation window's verdict from canned series ([#1959](https://github.com/corekraft/kore/issues/1959)) ([71e129d](https://github.com/corekraft/kore/commit/71e129d4c44866bfbf17130dd29969fefc98c15f)), closes [#1518](https://github.com/corekraft/kore/issues/1518)
* **harness:** let an expand step open with --expand-step none ([#1936](https://github.com/corekraft/kore/issues/1936)) ([e43fb51](https://github.com/corekraft/kore/commit/e43fb51aace1074562a5f8f98231e1b5b7e248a9)), closes [#1926](https://github.com/corekraft/kore/issues/1926)
* **image-policy:** enrol the golden-path namespaces from git behind the template flag ([#1918](https://github.com/corekraft/kore/issues/1918)) ([d0e595a](https://github.com/corekraft/kore/commit/d0e595a5035305e08b91b9bb324b9dce0ae43fe3))
* **image-policy:** give the template policy its own keyless trust setting ([#1922](https://github.com/corekraft/kore/issues/1922)) ([fcbf3f1](https://github.com/corekraft/kore/commit/fcbf3f13bc139e34ef3d894537ac46cef2854db6))
* **infra:** run the vps observability stack with scrape, rules, Loki and Grafana datasources ([#1927](https://github.com/corekraft/kore/issues/1927)) ([06535e3](https://github.com/corekraft/kore/commit/06535e399a38cae0547fabab57ab0c73a216a7f4)), closes [#1513](https://github.com/corekraft/kore/issues/1513)
* **kore:** add the eval command for an app candidate's manifests, flags and pattern ([#1934](https://github.com/corekraft/kore/issues/1934)) ([31532bf](https://github.com/corekraft/kore/commit/31532bf4571cf94257a72bcfce763c3c7b4307e5))
* **kore:** classify app migrations and enforce the contract release rules in eval ([#1974](https://github.com/corekraft/kore/issues/1974)) ([0d5a9ce](https://github.com/corekraft/kore/commit/0d5a9ce3c5cc1b4e77d79449b9a671f509020e1f)), closes [#1564](https://github.com/corekraft/kore/issues/1564)
* **observability:** record each service's evidence signals once ([#1943](https://github.com/corekraft/kore/issues/1943)) ([05aeea3](https://github.com/corekraft/kore/commit/05aeea34bb0fdd79d0eb0f14bacad54bbbd39938))
* **platform:** declare an internal and an optional external Gateway ([#1968](https://github.com/corekraft/kore/issues/1968)) ([08aefa8](https://github.com/corekraft/kore/commit/08aefa8b07c33c1f35393d4c6c9e4af4498b694d))
* **platform:** derive PostgreSQL instances from the service class behind a flag ([#1947](https://github.com/corekraft/kore/issues/1947)) ([0b4ebce](https://github.com/corekraft/kore/commit/0b4ebce693c1829e437cc246c0f18738535d3fb7))
* **platform:** gate the helm rollback refusal for argocd releases behind a flag ([#1954](https://github.com/corekraft/kore/issues/1954)) ([ec3594a](https://github.com/corekraft/kore/commit/ec3594ad80a50a16f53c3d78a06ca4ad2f926cfd))
* **platform:** read recorded series from Prometheus over the environment's kube context ([#1963](https://github.com/corekraft/kore/issues/1963)) ([f3c7ea6](https://github.com/corekraft/kore/commit/f3c7ea6e5a97f9900722f35bbc27bb7c8df379f5))
* **platform:** read template images as Sigstore bundles on the release authority ([#1976](https://github.com/corekraft/kore/issues/1976)) ([75a8f7f](https://github.com/corekraft/kore/commit/75a8f7f4ab490b0f0047c9eb8cfad36febc4cd17))
* **platform:** read the platform domain from a run-time variable ([#1933](https://github.com/corekraft/kore/issues/1933)) ([039c3de](https://github.com/corekraft/kore/commit/039c3deda0e65da98749b22724fe85f3e040c9e7))
* **platform:** render a maintenance deny sync window in the configuration AppProject ([#1956](https://github.com/corekraft/kore/issues/1956)) ([bf3e175](https://github.com/corekraft/kore/commit/bf3e175915c52c37a868385f5d59dea06193b3bb))
* **platform:** render the external Gateway and ListenerSet admission behind two feature flags ([#1977](https://github.com/corekraft/kore/issues/1977)) ([ba737b9](https://github.com/corekraft/kore/commit/ba737b996faccad10bb94ad730345b1e01cea052))
* **platform:** render the golden-path workload safety defaults behind a flag ([#1942](https://github.com/corekraft/kore/issues/1942)) ([8eae468](https://github.com/corekraft/kore/commit/8eae468294dbc0d4840f31495510b6d61b8fcafb))
* **platform:** scrape the agentgateway data plane and record its series ([#1937](https://github.com/corekraft/kore/issues/1937)) ([f436749](https://github.com/corekraft/kore/commit/f436749e5ed3aaf403fe2771653ce73a8849cd12))
* **platform:** wait for the Keycloak realm before the portal's proxy starts ([#1940](https://github.com/corekraft/kore/issues/1940)) ([7ba7add](https://github.com/corekraft/kore/commit/7ba7add944c5e327a1cabc738250be6b5c6286ae))
* **recovery:** declare vps recovery objectives per protection class ([#1941](https://github.com/corekraft/kore/issues/1941)) ([bc73635](https://github.com/corekraft/kore/commit/bc73635a5e2009e3a6227114556ddd7c9d5e1ec1))
* **release:** build, sign and lock the distroless kore-backup image ([#1971](https://github.com/corekraft/kore/issues/1971)) ([ba09b31](https://github.com/corekraft/kore/commit/ba09b312b6e677f953c09f94c271bde5c8ea057b)), closes [#1639](https://github.com/corekraft/kore/issues/1639)
* **vps:** install reboot-notifier in the base role so a required reboot is visible ([#1962](https://github.com/corekraft/kore/issues/1962)) ([3940546](https://github.com/corekraft/kore/commit/39405467bd94f43c9d4c6e5eda647b404536f473)), closes [#1604](https://github.com/corekraft/kore/issues/1604)
* **vps:** publish each Gateway from the host through one port table ([#1939](https://github.com/corekraft/kore/issues/1939)) ([fef22b7](https://github.com/corekraft/kore/commit/fef22b7a4662bfd02bd5cc1434e616b3dec128a2))


### Bug fixes

* **cluster:** refuse a running cluster that differs from the overlay ([#1683](https://github.com/corekraft/kore/issues/1683)) ([#1979](https://github.com/corekraft/kore/issues/1979)) ([18f17a8](https://github.com/corekraft/kore/commit/18f17a80fbc05da6d8e312b9b1e4468aa9d578fa))
* **platform:** await golden-path sign-in Applications after the portal starts ([#1919](https://github.com/corekraft/kore/issues/1919)) ([1219664](https://github.com/corekraft/kore/commit/1219664c7304e706c2af4828c11d49ebc8a45f40))
* **platform:** scope the component's Application check to the platform Applications ([#1924](https://github.com/corekraft/kore/issues/1924)) ([832e42a](https://github.com/corekraft/kore/commit/832e42a5a5581ba96c3870b1f439cc8d036898dd))
* **runner:** decode process output once so split characters survive ([#1948](https://github.com/corekraft/kore/issues/1948)) ([8d80ceb](https://github.com/corekraft/kore/commit/8d80cebb121b5ad65df597373a4e6bf87281f090))


### Documentation

* **adr:** point ADRs 0127, 0138 and 0142 at the ADRs that refine them ([#1964](https://github.com/corekraft/kore/issues/1964)) ([e0cb594](https://github.com/corekraft/kore/commit/e0cb5942ecc9f9282e01d9d550ccd899533b87bb)), closes [#1503](https://github.com/corekraft/kore/issues/1503)
* **operations:** mark unbuilt vps commands as planned text, not code ([#1973](https://github.com/corekraft/kore/issues/1973)) ([c02ca00](https://github.com/corekraft/kore/commit/c02ca00b5c322ccc5beded8a942fe2fbaf88c59a)), closes [#1669](https://github.com/corekraft/kore/issues/1669)
* **operations:** write the box rebuild guide and recovery kit list ([#1955](https://github.com/corekraft/kore/issues/1955)) ([969351c](https://github.com/corekraft/kore/commit/969351c0d8402108c168bd159c312f1b92b0527e)), closes [#1669](https://github.com/corekraft/kore/issues/1669)
* **plans:** correct the plan 15 outcome count to thirteen confirmed, one partly shown ([#1967](https://github.com/corekraft/kore/issues/1967)) ([e162da6](https://github.com/corekraft/kore/commit/e162da6c563578a221579c1042f39803c1bd3b38))
* **platform:** point ADRs 0025, 0037 and 0042 at the app-model decisions ([#1945](https://github.com/corekraft/kore/issues/1945)) ([6111831](https://github.com/corekraft/kore/commit/61118314dbcd4062a2ba983dfa7edbe67b7cccca)), closes [#1560](https://github.com/corekraft/kore/issues/1560)

## [0.25.0](https://github.com/corekraft/kore/compare/v0.24.0...v0.25.0) (2026-11-23)


### Features

* **backstage:** enable in-app sign-in with a session secret, the frame callback and a groups mapper ([#1896](https://github.com/corekraft/kore/issues/1896)) ([619829c](https://github.com/corekraft/kore/commit/619829cb19a2706b03eb6e3274310ddc1151b065))
* **cluster:** gate the docker inspect mapping check behind drift-listing-mappings ([#1905](https://github.com/corekraft/kore/issues/1905)) ([54846b1](https://github.com/corekraft/kore/commit/54846b1584a7dc3fb34a6f744f35f3f42ec96e8e))
* **harness:** make hc the only session path and retire the herdr code ([#1893](https://github.com/corekraft/kore/issues/1893)) ([e349100](https://github.com/corekraft/kore/commit/e349100c66884bfd10c1212c34f1f0f244bce1b1))
* **image-policy:** admit the golden-path template images by signature behind a flag ([#1904](https://github.com/corekraft/kore/issues/1904)) ([62e26ef](https://github.com/corekraft/kore/commit/62e26ef9324caf770ec380fb7e579af7037ae1df))


### Bug fixes

* **scan:** leave CHANGELOG.md out of the working-tree secret pass file list ([#1894](https://github.com/corekraft/kore/issues/1894)) ([40d809b](https://github.com/corekraft/kore/commit/40d809bd748cf248aa3a642b89e8df7d06c12eeb))


### Refactoring

* **harness:** merge outcome close into an outcome record rerun ([#1914](https://github.com/corekraft/kore/issues/1914)) ([244a963](https://github.com/corekraft/kore/commit/244a96355e14d3b2492c31a09f19f198a0503be4))
* **harness:** merge plan clear-next into plan next --clear ([#1912](https://github.com/corekraft/kore/issues/1912)) ([b9b11ce](https://github.com/corekraft/kore/commit/b9b11ce077d0f4fd1f12cad066ad5698a7879d0e))
* **harness:** merge queue send-backs into escalate --check ([#1906](https://github.com/corekraft/kore/issues/1906)) ([57245ab](https://github.com/corekraft/kore/commit/57245ab7a125292eeb923c2792ad68db124c5098))
* **harness:** remove the review resample command ([#1787](https://github.com/corekraft/kore/issues/1787)) ([#1908](https://github.com/corekraft/kore/issues/1908)) ([3f98483](https://github.com/corekraft/kore/commit/3f98483342a4dbcaa5b2869a3d6b0c72c58df482))
* **harness:** remove the session prompt-size command ([#1909](https://github.com/corekraft/kore/issues/1909)) ([0f7aa10](https://github.com/corekraft/kore/commit/0f7aa10326c9bd0c958cd7a0622ce2a57055baf5)), closes [#1787](https://github.com/corekraft/kore/issues/1787)


### Documentation

* name terminals, reports and the hc tag in the glossary and AGENTS ([#1900](https://github.com/corekraft/kore/issues/1900)) ([ac2ea10](https://github.com/corekraft/kore/commit/ac2ea10578fb2c624cf143d1e1ee31bf398267f4))
* **plans:** mark deployed-by-digest partly shown, admission accepted as not shown ([#1899](https://github.com/corekraft/kore/issues/1899)) ([6e27069](https://github.com/corekraft/kore/commit/6e270693673479df7fabea96fa82a82ac0b9a86c))
* **plans:** mark plan 15 done ([#1902](https://github.com/corekraft/kore/issues/1902)) ([e5b86db](https://github.com/corekraft/kore/commit/e5b86db79b1598872be8f51858316ee5578ff49f))
* **plans:** mark plan 16 done after the approved removals ([#1915](https://github.com/corekraft/kore/issues/1915)) ([43e17ae](https://github.com/corekraft/kore/commit/43e17ae7d07fc5043ac1561f6940138f13a43147))
* **plans:** record plan 16 step 2 facts proven live on kore-agents ([#1917](https://github.com/corekraft/kore/issues/1917)) ([73752b1](https://github.com/corekraft/kore/commit/73752b1b53fc16b78df13f851e6efa3eba21d156))
* **plans:** tick plan 15 step 6 item 3 and confirm the outcome record ([#1898](https://github.com/corekraft/kore/issues/1898)) ([61666f5](https://github.com/corekraft/kore/commit/61666f5d44b79438cf3294916c07878a60255553))
* **plans:** tick plan 16 step 6 items merged and record what is left ([#1901](https://github.com/corekraft/kore/issues/1901)) ([c243c45](https://github.com/corekraft/kore/commit/c243c451ada9135e6bbefe446be46f10ecff38fd))

## [0.24.0](https://github.com/corekraft/kore/compare/v0.23.0...v0.24.0) (2026-11-23)


### Features

* **backstage:** read the argo cd view as the backstage service account ([#1888](https://github.com/corekraft/kore/issues/1888)) ([a987b76](https://github.com/corekraft/kore/commit/a987b76af80647df833b3f738eedd431a5e463ab))
* **harness:** activate hc-sessions in local ([#1887](https://github.com/corekraft/kore/issues/1887)) ([c3c7190](https://github.com/corekraft/kore/commit/c3c71903efd4c0e1874a51541348689a6da31538))


### Documentation

* file idea 0081, verify hc-sessions in local under the owner waiver ([#1885](https://github.com/corekraft/kore/issues/1885)) ([77a1a1d](https://github.com/corekraft/kore/commit/77a1a1deee1b1df364a172b3e81a8b87b42c8a5d))
* **plans:** record hc-sessions on in local under the owner waiver ([#1890](https://github.com/corekraft/kore/issues/1890)) ([1c24e3f](https://github.com/corekraft/kore/commit/1c24e3f8bec8f1644c41c9fbbc91ca1162182758))

## [0.23.0](https://github.com/corekraft/kore/compare/v0.22.0...v0.23.0) (2026-11-23)


### Features

* **flags:** record the hc pin and declare the hc-sessions flag ([#1811](https://github.com/corekraft/kore/issues/1811)) ([482efa6](https://github.com/corekraft/kore/commit/482efa6c9d2ab1a420bdd89a0cd332efe1ad1288))
* **flow:** split flow-report figures by ledger source ([#1864](https://github.com/corekraft/kore/issues/1864)) ([de70b09](https://github.com/corekraft/kore/commit/de70b09e52aabf462d9daf92984742c640d2b16c))
* **harness:** add the help record, domain guides and registry specs ([#1814](https://github.com/corekraft/kore/issues/1814)) ([3c4e040](https://github.com/corekraft/kore/commit/3c4e04038152416ff265e31f9e22e5f0f6af7535))
* **harness:** kb-check fails a doc naming a missing harness command or flag ([#1849](https://github.com/corekraft/kore/issues/1849)) ([aff8586](https://github.com/corekraft/kore/commit/aff8586b83776f25e1636b5e93fb214cb5592942))
* **harness:** kb-check fails a harness source string that names a missing command ([#1853](https://github.com/corekraft/kore/issues/1853)) ([0af9355](https://github.com/corekraft/kore/commit/0af93550d260ffe80e43f0569178e1213e15e20d)), closes [#1850](https://github.com/corekraft/kore/issues/1850) [#1789](https://github.com/corekraft/kore/issues/1789)
* **harness:** make command help required and delete the exemption list ([#1846](https://github.com/corekraft/kore/issues/1846)) ([313516c](https://github.com/corekraft/kore/commit/313516c8b924da4b94930461fc0230192d322177))
* **harness:** point the session hints at the help guide ([#1839](https://github.com/corekraft/kore/issues/1839)) ([a5bfb9b](https://github.com/corekraft/kore/commit/a5bfb9b838a448eb7ea44cdc92cd8b187290b5bc))
* **harness:** render the three help levels from the dispatcher ([#1820](https://github.com/corekraft/kore/issues/1820)) ([57f1307](https://github.com/corekraft/kore/commit/57f130749af93461c408b1792ce09d7b86ad2fd4))
* **hook:** let every role read the harness help at each level ([#1844](https://github.com/corekraft/kore/issues/1844)) ([c447e4e](https://github.com/corekraft/kore/commit/c447e4eaec3dfaf2abea961f96542857aac2b372)), closes [#1802](https://github.com/corekraft/kore/issues/1802) [#1789](https://github.com/corekraft/kore/issues/1789)
* **hook:** let role terminals use hc reads and refuse raw hc commands ([#1835](https://github.com/corekraft/kore/issues/1835)) ([0c7d7ef](https://github.com/corekraft/kore/commit/0c7d7efd686e63f6df9fe440bc3c6c0a04d00b08))
* **ledger:** accept the terminal source beside herdr ([#1854](https://github.com/corekraft/kore/issues/1854)) ([3a06106](https://github.com/corekraft/kore/commit/3a0610659770b08b7e223d3eb4f258db1326bd9e))
* **ledger:** follow hc events and write terminal ledger events ([#1859](https://github.com/corekraft/kore/issues/1859)) ([5156881](https://github.com/corekraft/kore/commit/5156881a870e1df3c799e27747769339f4fa4d9c))
* **orchestrator:** recover lost hc sessions and tell the attended terminal ([#1858](https://github.com/corekraft/kore/issues/1858)) ([0039cb3](https://github.com/corekraft/kore/commit/0039cb3b7d3a3b1839fbbacd55918697bc6b59fa))
* **session:** add session exec, the hc launch wrapper ([#1812](https://github.com/corekraft/kore/issues/1812)) ([72db040](https://github.com/corekraft/kore/commit/72db040759a831d7164a0a5a056ebfab32187c29))
* **session:** add session report and read it in session wait ([#1825](https://github.com/corekraft/kore/issues/1825)) ([0525aec](https://github.com/corekraft/kore/commit/0525aec3013663c871307f41fbbae56993bd63be))
* **session:** add the record fields and route a session by backend ([#1819](https://github.com/corekraft/kore/issues/1819)) ([a377edb](https://github.com/corekraft/kore/commit/a377edbb9c7294a83e43b5282688b723f7db31a2))
* **session:** finish hc briefs with session report ([#1861](https://github.com/corekraft/kore/issues/1861)) ([12da50c](https://github.com/corekraft/kore/commit/12da50c2165b2dd0d5384c6d7987743737c69c46))
* **session:** pass the role definition to claude from session exec ([#1870](https://github.com/corekraft/kore/issues/1870)) ([89e6029](https://github.com/corekraft/kore/commit/89e602939d61b371ab64e90dc68527787de71650))
* **session:** reuse the worktree of a session lost with its parent ([#1860](https://github.com/corekraft/kore/issues/1860)) ([b7c5d4d](https://github.com/corekraft/kore/commit/b7c5d4db722dbff95eb69a69e7dea63a768552d8))
* **session:** send, close and check on hc terminals ([#1855](https://github.com/corekraft/kore/issues/1855)) ([c934d9b](https://github.com/corekraft/kore/commit/c934d9b95bf845b36725d3256745a628dbbd5d09))
* **session:** spawn a role on hc behind hc-sessions ([#1848](https://github.com/corekraft/kore/issues/1848)) ([73dac50](https://github.com/corekraft/kore/commit/73dac50768d709e5be50f67bd19d95f42dfec678))
* **session:** start the ledger watch at spawn and restart it in the tick ([#1862](https://github.com/corekraft/kore/issues/1862)) ([464b693](https://github.com/corekraft/kore/commit/464b693f30602c161215a7c8fa8a92bce49674fc))
* **session:** wait on pr checks through hc children ([#1863](https://github.com/corekraft/kore/issues/1863)) ([a534668](https://github.com/corekraft/kore/commit/a534668de2e338d3ef411dbf35f3856667ad128e))
* **terminal:** add HcTerminals over the injected runner ([#1823](https://github.com/corekraft/kore/issues/1823)) ([95a79fb](https://github.com/corekraft/kore/commit/95a79fb8a2fb9df3ec54b8b29983f7a3e96bbedb))
* **terminal:** add the line-stream seam and HcTerminals events ([#1857](https://github.com/corekraft/kore/issues/1857)) ([ff01548](https://github.com/corekraft/kore/commit/ff01548827ce9ee5abaef2a7bb8246aa052902c2))
* **terminal:** add the Terminals port, FakeTerminals and the shared contract ([#1813](https://github.com/corekraft/kore/issues/1813)) ([b06b6a9](https://github.com/corekraft/kore/commit/b06b6a9f94218048210a6ba3acfbf641ab7b6407))
* **testing:** add the browser token test for a delivered golden-path Service ([#1816](https://github.com/corekraft/kore/issues/1816)) ([e826b77](https://github.com/corekraft/kore/commit/e826b776ca9b06b6b346a4f59c84deab6f20b7d5))


### Bug fixes

* **charts:** build an https redirect uri for the golden-path BFF behind the gateway ([#1836](https://github.com/corekraft/kore/issues/1836)) ([9023ee0](https://github.com/corekraft/kore/commit/9023ee0a32a1df035820c14efa29f216142a9348))
* **charts:** read the oidc client secret from the clientSecret key ([#1822](https://github.com/corekraft/kore/issues/1822)) ([f07a70a](https://github.com/corekraft/kore/commit/f07a70ab7a8e83bade22f9a6b6e19de3eb4134dc))
* **charts:** run the golden-path BFF as one replica while sign-in is on ([#1837](https://github.com/corekraft/kore/issues/1837)) ([78553ce](https://github.com/corekraft/kore/commit/78553ce9aacc6ac32db5d703b88f47573b7ff2ad))
* **charts:** trust the local CA in the golden-path BFF while sign-in is on ([#1827](https://github.com/corekraft/kore/issues/1827)) ([6ce8f88](https://github.com/corekraft/kore/commit/6ce8f888d7b4acf6cfc736821047bec49b77f475))
* **session:** document session exec in the help record ([#1821](https://github.com/corekraft/kore/issues/1821)) ([e377c75](https://github.com/corekraft/kore/commit/e377c75baadeb05ddca9a7a9be0078422de5f778))
* **session:** keep waiting when a message wakes hc wait ([#1877](https://github.com/corekraft/kore/issues/1877)) ([8b21a44](https://github.com/corekraft/kore/commit/8b21a443797e13f12fd66f29eb2447b8f0b61353))
* **session:** launch roles with Code Mode off so the guard reads Bash ([#1873](https://github.com/corekraft/kore/issues/1873)) ([24c4fdf](https://github.com/corekraft/kore/commit/24c4fdfc462d369f71a292aaf482c6a283484167))
* **terminal:** keep the notify row's run free of a parent lookup ([#1856](https://github.com/corekraft/kore/issues/1856)) ([0bbb9b2](https://github.com/corekraft/kore/commit/0bbb9b2fb279728b8e09c8e8c80127876c24f143)), closes [#1765](https://github.com/corekraft/kore/issues/1765)
* **terminal:** parse the real hc events shapes ([#1869](https://github.com/corekraft/kore/issues/1869)) ([8d70779](https://github.com/corekraft/kore/commit/8d70779496d94c3c9d25b39f62d11ba3a94ca787))
* **terminal:** read a terminal status from hc get object shape ([#1875](https://github.com/corekraft/kore/issues/1875)) ([6d77526](https://github.com/corekraft/kore/commit/6d77526bf9fa31a126421b4a405cedfeed123ef5))
* **testing:** expect golden-path-signin on in local ([#1852](https://github.com/corekraft/kore/issues/1852)) ([8453839](https://github.com/corekraft/kore/commit/8453839e21a1dfb8096146caf14a3aae90435421))
* **testing:** read the token check's session cookies from the browser ([#1840](https://github.com/corekraft/kore/issues/1840)) ([4012a8e](https://github.com/corekraft/kore/commit/4012a8e864f6a7caa127a21d6cb797fee0cd4fb9)), closes [#1838](https://github.com/corekraft/kore/issues/1838) [#1116](https://github.com/corekraft/kore/issues/1116)


### Documentation

* **decisions:** record hc-native sessions and the launch-wrapper token ([#1810](https://github.com/corekraft/kore/issues/1810)) ([611361e](https://github.com/corekraft/kore/commit/611361e4d24760c09ddad4db37cf848cd95f48e0))
* **harness:** document the guardrail, ruleset and flag domains in the help guide ([#1832](https://github.com/corekraft/kore/issues/1832)) ([14dd5e1](https://github.com/corekraft/kore/commit/14dd5e188961ec9749decec0ca37f22140700dd3))
* **harness:** document the hook domains in the help guide ([#1828](https://github.com/corekraft/kore/issues/1828)) ([bef49cf](https://github.com/corekraft/kore/commit/bef49cf85a593cf67efd4f1ac01cef05c4dbd045))
* **harness:** document the judge, approve and review domains in the help guide ([#1831](https://github.com/corekraft/kore/issues/1831)) ([b6f48a8](https://github.com/corekraft/kore/commit/b6f48a8d53146ce85c60ffeddac801acf9fad19f))
* **harness:** document the ledger, decision and status domains in the help guide ([#1834](https://github.com/corekraft/kore/issues/1834)) ([c8a716e](https://github.com/corekraft/kore/commit/c8a716e1afa9d1911190e803aaf59ef0a5a85afc))
* **harness:** document the plan, adr and idea domains in the help guide ([#1826](https://github.com/corekraft/kore/issues/1826)) ([afb2fd1](https://github.com/corekraft/kore/commit/afb2fd1ec23ae1017e897e306469f9e52df6e170))
* **harness:** document the pr, queue and orchestrate domains in the help guide ([#1829](https://github.com/corekraft/kore/issues/1829)) ([0908818](https://github.com/corekraft/kore/commit/090881805c2ab3056b056c9e2cdff6d4c36e8e4c))
* **harness:** document the retro, outcome, evaluate and flow domains in the help guide ([#1833](https://github.com/corekraft/kore/issues/1833)) ([18487cb](https://github.com/corekraft/kore/commit/18487cb95bce486ca6913260a57721c018b211ea))
* **harness:** document the session and skill domains in the help guide ([#1830](https://github.com/corekraft/kore/issues/1830)) ([707e2ba](https://github.com/corekraft/kore/commit/707e2bad3e2db5e2fd96bf10a8ff8e86eb5aad00))
* **harness:** point skills and docs at the help guide ([#1843](https://github.com/corekraft/kore/issues/1843)) ([6de58d5](https://github.com/corekraft/kore/commit/6de58d5c367bc6654745282b6e200103ace52ea9))
* **help:** define the help guide and teach add-command to declare it ([#1818](https://github.com/corekraft/kore/issues/1818)) ([bdedaeb](https://github.com/corekraft/kore/commit/bdedaebc4c7044f55f45bf4561e2b96ac8e10d9a)), closes [#1793](https://github.com/corekraft/kore/issues/1793) [#1789](https://github.com/corekraft/kore/issues/1789)
* **ideas:** file the writer sandbox as idea 0078 ([#1808](https://github.com/corekraft/kore/issues/1808)) ([b5d785b](https://github.com/corekraft/kore/commit/b5d785bf89bd18199f99b6be80d89409b3fe5487))
* **ideas:** record the browser token check outcome for [#1116](https://github.com/corekraft/kore/issues/1116) ([#1845](https://github.com/corekraft/kore/issues/1845)) ([f3f685a](https://github.com/corekraft/kore/commit/f3f685a87b39c35c4ed9c237909fc9f4668de474))
* **ideas:** record the delivery-stage timer outcome for [#1113](https://github.com/corekraft/kore/issues/1113) ([#1790](https://github.com/corekraft/kore/issues/1790)) ([a973900](https://github.com/corekraft/kore/commit/a9739007ade4461d5dd52e2add97f993fe6ab434))
* **ideas:** record the golden-path sign-in outcome for [#1747](https://github.com/corekraft/kore/issues/1747) and turn the flag on in local ([#1847](https://github.com/corekraft/kore/issues/1847)) ([8bca961](https://github.com/corekraft/kore/commit/8bca961dbb4be553444d19bdb6281a56a46a6734))
* **plans:** mark plan 17 done and update plan 16 next ([#1878](https://github.com/corekraft/kore/issues/1878)) ([ccce45c](https://github.com/corekraft/kore/commit/ccce45c0fc20f2dc26cf9c1ff3c002970d3fc489)), closes [#1765](https://github.com/corekraft/kore/issues/1765)
* **plans:** record the kore-agents Linux footprint baseline for Now ([#1866](https://github.com/corekraft/kore/issues/1866)) ([1078cef](https://github.com/corekraft/kore/commit/1078cefab5ff6b884b55c41c4b0ab07b2171b47e))
* **plans:** record the next step for plan 15 after the sign-in live runs ([#1842](https://github.com/corekraft/kore/issues/1842)) ([a280600](https://github.com/corekraft/kore/commit/a28060001c9207cb536f77fcbfaefb659f282b88))
* **plans:** record the next step for plans 16 and 17 ([#1817](https://github.com/corekraft/kore/issues/1817)) ([7b7a445](https://github.com/corekraft/kore/commit/7b7a4459dbf299e44a9ad99f67c11d83f937f2ba))
* **plans:** rewrite the plan 15 outcome record and tick step 4 item 4 ([#1882](https://github.com/corekraft/kore/issues/1882)) ([4c2c59f](https://github.com/corekraft/kore/commit/4c2c59f9945cb143a09b18e1f0b74dc59452f9f0))
* **plans:** tick plan 15 step 5 items 1, 3, 4 and step 6 items 1, 2 on recorded live proof ([#1879](https://github.com/corekraft/kore/issues/1879)) ([131066a](https://github.com/corekraft/kore/commit/131066ab9b0d8c76e787d828421051229bb6865a))
* **plans:** tick plan 16 steps 1-4 and plan 17 step 1 ([#1865](https://github.com/corekraft/kore/issues/1865)) ([8bb7566](https://github.com/corekraft/kore/commit/8bb75663349931077a7d32d23142bf5a59ad76cd))
* **plans:** update the plan 15 next line after the footprint tick ([#1871](https://github.com/corekraft/kore/issues/1871)) ([1a4d2a2](https://github.com/corekraft/kore/commit/1a4d2a2d11c6e18f92b864cb8894bf8dac9f0a71))

## [0.22.0](https://github.com/corekraft/kore/compare/v0.21.0...v0.22.0) (2026-11-22)


### Features

* **charts:** route the sign-in paths to the BFF behind golden-path-signin ([#1762](https://github.com/corekraft/kore/issues/1762)) ([bfa2cc3](https://github.com/corekraft/kore/commit/bfa2cc3fcc3f65d2787d4c36df131cc3f2d2d762)), closes [#1761](https://github.com/corekraft/kore/issues/1761)
* **platform:** read footprint swap on linux from /proc/meminfo ([#1759](https://github.com/corekraft/kore/issues/1759)) ([de4e70e](https://github.com/corekraft/kore/commit/de4e70ee6f4921f9bd5302ca5c8f848240ccbc64)), closes [#1755](https://github.com/corekraft/kore/issues/1755)
* **templates:** add the whoami probe route to the kotlin bff behind golden-path-signin ([#1763](https://github.com/corekraft/kore/issues/1763)) ([acf1d29](https://github.com/corekraft/kore/commit/acf1d293c516344c5966645a256d1de6ac812169)), closes [#1760](https://github.com/corekraft/kore/issues/1760)
* **testing:** run the sign-in check against a delivered golden-path Service ([#1764](https://github.com/corekraft/kore/issues/1764)) ([5c7e556](https://github.com/corekraft/kore/commit/5c7e55684176a75bc618e8ce1cbd995b7fd4a9f9))


### Documentation

* **ideas:** record the golden-path scale and p95 outcome for [#1114](https://github.com/corekraft/kore/issues/1114) ([#1753](https://github.com/corekraft/kore/issues/1753)) ([95b0490](https://github.com/corekraft/kore/commit/95b04902720b397f267885c91c0833ca7d47747d))
* **plans:** grill plan 16 and split the help guide into plan 17 ([#1766](https://github.com/corekraft/kore/issues/1766)) ([410b6b5](https://github.com/corekraft/kore/commit/410b6b571d7aed6729583b22324885fb70519a76))
* **plans:** plan hc-native harness sessions ([#1757](https://github.com/corekraft/kore/issues/1757)) ([bd13639](https://github.com/corekraft/kore/commit/bd136394897fb6c8b91ba57b80dcfd9ffadef199))

## [0.21.0](https://github.com/corekraft/kore/compare/v0.20.0...v0.21.0) (2026-11-22)


### Features

* **infra:** add herdr-core and remove moshi from the agents vm ([#1725](https://github.com/corekraft/kore/issues/1725)) ([5d3ddcf](https://github.com/corekraft/kore/commit/5d3ddcf0dbfd5277bcf59cff171dd4d257298fc6))
* **platform:** add the live check that a service alert reaches the contact point ([#1719](https://github.com/corekraft/kore/issues/1719)) ([28d8e48](https://github.com/corekraft/kore/commit/28d8e487c9fb8c1d2d2e865ec6ea91f4502c8810))
* **platform:** give each golden-path Service a Keycloak client behind golden-path-signin ([#1751](https://github.com/corekraft/kore/issues/1751)) ([65d0c90](https://github.com/corekraft/kore/commit/65d0c90f9d01ec138feae9d052b164a301dfb755))
* **platform:** label a new Service's namespace for the shared Gateway ([#1740](https://github.com/corekraft/kore/issues/1740)) ([c5d1d2a](https://github.com/corekraft/kore/commit/c5d1d2ae092222cfdf63977eb958d65064a2f2a6)), closes [#1739](https://github.com/corekraft/kore/issues/1739) [#1113](https://github.com/corekraft/kore/issues/1113)
* **platform:** register the delivery-probe Service ([#1737](https://github.com/corekraft/kore/issues/1737)) ([d4c5cfc](https://github.com/corekraft/kore/commit/d4c5cfcdf3bbe6b5235371057e25de8d862f1ebe)), closes [#1113](https://github.com/corekraft/kore/issues/1113)
* **platform:** run the Backstage client through the Crossplane Keycloak provider ([#1733](https://github.com/corekraft/kore/issues/1733)) ([aa20a13](https://github.com/corekraft/kore/commit/aa20a13dbf9b303e46a612480c7739f1f8712376)), closes [#1730](https://github.com/corekraft/kore/issues/1730) [#1115](https://github.com/corekraft/kore/issues/1115) [#1111](https://github.com/corekraft/kore/issues/1111)
* **templates:** add the golden-path sign-in flow to the kotlin bff ([#1750](https://github.com/corekraft/kore/issues/1750)) ([52c99f9](https://github.com/corekraft/kore/commit/52c99f99ee9e1ea9fa1fd74f76537162d3890ec5))


### Bug fixes

* **platform:** derive the sign-in check's hosts from the platform-domain helpers ([#1722](https://github.com/corekraft/kore/issues/1722)) ([8c34040](https://github.com/corekraft/kore/commit/8c34040e61756091262149b45d00747a88bd3942)), closes [#1720](https://github.com/corekraft/kore/issues/1720) [#1115](https://github.com/corekraft/kore/issues/1115)
* **platform:** enable client-admin-api:v2 on the platform Keycloak behind platform-portal ([#1731](https://github.com/corekraft/kore/issues/1731)) ([27a1a83](https://github.com/corekraft/kore/commit/27a1a830ce2610d3fb282521c88e7da9a9e29687))
* **platform:** evaluate service alert rules in grafana, not through pushed alerts ([#1738](https://github.com/corekraft/kore/issues/1738)) ([1fc3612](https://github.com/corekraft/kore/commit/1fc36125c5de877e7921b895cb304d3d527a056f))
* **platform:** read the shared route's Accepted time for the certificate stage ([#1749](https://github.com/corekraft/kore/issues/1749)) ([1849731](https://github.com/corekraft/kore/commit/1849731905cf83711e8b84c32a33ccbb57ba4874))
* **platform:** retry the sign-in check's user removal with a fresh admin token ([#1726](https://github.com/corekraft/kore/issues/1726)) ([f8a1958](https://github.com/corekraft/kore/commit/f8a1958d64919e40cfb6354f437f1338ed37050b)), closes [#1724](https://github.com/corekraft/kore/issues/1724) [#1115](https://github.com/corekraft/kore/issues/1115)
* **platform:** serve the portal at the host the shared gateway answers ([#1727](https://github.com/corekraft/kore/issues/1727)) ([eae2db3](https://github.com/corekraft/kore/commit/eae2db3aab1158144a6c7123894e3af912b9927c))
* **platform:** start the sign-in check at the proxy and accept its sign-in page refusal ([#1729](https://github.com/corekraft/kore/issues/1729)) ([2a22e84](https://github.com/corekraft/kore/commit/2a22e84b20aef7ce26b2c46bb176818ceb1d3e4b)), closes [#1728](https://github.com/corekraft/kore/issues/1728) [#1115](https://github.com/corekraft/kore/issues/1115)
* **testing:** ask the sign-in check Backstage's readiness route ([#1735](https://github.com/corekraft/kore/issues/1735)) ([c046051](https://github.com/corekraft/kore/commit/c046051e1813260ec13c2de68dd4dd7be9898580)), closes [#1115](https://github.com/corekraft/kore/issues/1115) [#1111](https://github.com/corekraft/kore/issues/1111)
* **testing:** create the sign-in check user with no required actions ([#1734](https://github.com/corekraft/kore/issues/1734)) ([a4e61fa](https://github.com/corekraft/kore/commit/a4e61fa63c677437870c024eaf9f98eae35f2e0e)), closes [#1115](https://github.com/corekraft/kore/issues/1115) [#1111](https://github.com/corekraft/kore/issues/1111)


### Documentation

* **ideas:** record the alert delivery outcome for [#1118](https://github.com/corekraft/kore/issues/1118) ([#1743](https://github.com/corekraft/kore/issues/1743)) ([bf14522](https://github.com/corekraft/kore/commit/bf14522afe6caf6023b20149a83403f131d907c0))
* **ideas:** record the sign-in check outcome for [#1115](https://github.com/corekraft/kore/issues/1115) ([#1736](https://github.com/corekraft/kore/issues/1736)) ([a3af759](https://github.com/corekraft/kore/commit/a3af7594e6f8907c3859100a0796043d3c59c04a)), closes [#1111](https://github.com/corekraft/kore/issues/1111)
* **plans:** hand off the delivery timer and sign-in work ([#1752](https://github.com/corekraft/kore/issues/1752)) ([f125307](https://github.com/corekraft/kore/commit/f12530763f0a9cf74c4ae4f5a9bec61cb54ef5e2))

## [0.20.0](https://github.com/corekraft/kore/compare/v0.19.1...v0.20.0) (2026-11-21)


### Features

* **platform:** apply the Service records through a second Argo CD Application ([#1710](https://github.com/corekraft/kore/issues/1710)) ([8728fde](https://github.com/corekraft/kore/commit/8728fde221b4e6712d10e0138b03309e9ae587f6))
* **platform:** run the Kore-built Backstage image from its release lock ([#1709](https://github.com/corekraft/kore/issues/1709)) ([53bc692](https://github.com/corekraft/kore/commit/53bc69282c91dfe4ea81831cf0e1f82c83d3cb04))


### Bug fixes

* **backstage:** set managed-by annotations on every catalog entity ([#1713](https://github.com/corekraft/kore/issues/1713)) ([8a35813](https://github.com/corekraft/kore/commit/8a35813caaf0472cfbab6bcf0d13cb52a1575bbd)), closes [#1712](https://github.com/corekraft/kore/issues/1712) [#1111](https://github.com/corekraft/kore/issues/1111) [#1318](https://github.com/corekraft/kore/issues/1318) [#1708](https://github.com/corekraft/kore/issues/1708)

## [0.19.1](https://github.com/corekraft/kore/compare/v0.19.0...v0.19.1) (2026-11-21)


### Bug fixes

* **platform:** divide backstage's database by schema, not by database ([#1702](https://github.com/corekraft/kore/issues/1702)) ([2f1ab33](https://github.com/corekraft/kore/commit/2f1ab33e92fd3ebd32a01006ca71b9b8a0dcaf42)), closes [#1700](https://github.com/corekraft/kore/issues/1700) [#1111](https://github.com/corekraft/kore/issues/1111) [#1318](https://github.com/corekraft/kore/issues/1318)
* **platform:** give prometheus 2Gi under platform-portal ([#1706](https://github.com/corekraft/kore/issues/1706)) ([072f34a](https://github.com/corekraft/kore/commit/072f34a4b49b647cc4b08f3349969d3ba16b3ffd)), closes [#1705](https://github.com/corekraft/kore/issues/1705) [#1111](https://github.com/corekraft/kore/issues/1111) [#1318](https://github.com/corekraft/kore/issues/1318)

## [0.19.0](https://github.com/corekraft/kore/compare/v0.18.0...v0.19.0) (2026-11-21)


### Features

* **platform:** move the local domain to kore.internal and keep kore.local as an alias ([#1684](https://github.com/corekraft/kore/issues/1684)) ([070d4d5](https://github.com/corekraft/kore/commit/070d4d5d30fa1e8a08c5cbe994165d83ff8bc394)), closes [#1217](https://github.com/corekraft/kore/issues/1217) [#1215](https://github.com/corekraft/kore/issues/1215)


### Bug fixes

* **platform:** advertise Keycloak's https issuer behind the platform Gateway ([#1697](https://github.com/corekraft/kore/issues/1697)) ([b405ad3](https://github.com/corekraft/kore/commit/b405ad3e0bb0145d909a5c9e59dfe163f065e323)), closes [#1696](https://github.com/corekraft/kore/issues/1696) [#1111](https://github.com/corekraft/kore/issues/1111) [#1318](https://github.com/corekraft/kore/issues/1318)
* **platform:** declare the features map in the service-observability values schema ([#1693](https://github.com/corekraft/kore/issues/1693)) ([6ec6ada](https://github.com/corekraft/kore/commit/6ec6ada335996ced7f7c790fc8082f6eff204b3d)), closes [#1692](https://github.com/corekraft/kore/issues/1692) [#1318](https://github.com/corekraft/kore/issues/1318) [#1111](https://github.com/corekraft/kore/issues/1111)
* **platform:** dial the Gateway on the host entry port in live helpers ([#1691](https://github.com/corekraft/kore/issues/1691)) ([aee838f](https://github.com/corekraft/kore/commit/aee838f9b15fdb6cc643169301516286bb870e33))
* **platform:** give the Backstage containers a numeric runAsUser ([#1699](https://github.com/corekraft/kore/issues/1699)) ([928eef7](https://github.com/corekraft/kore/commit/928eef70f6763debf5f6f980872572d67541e69f))
* **platform:** route Keycloak on the platform Gateway so Backstage can discover its issuer ([#1695](https://github.com/corekraft/kore/issues/1695)) ([e8479a2](https://github.com/corekraft/kore/commit/e8479a2b589e6d614ecb7f38b0ddcd3a45bd4db3))
* **platform:** upgrade the golden-path delivery before the Application gate ([#1687](https://github.com/corekraft/kore/issues/1687)) ([79190d0](https://github.com/corekraft/kore/commit/79190d04379faf27c852146d73f61d1d9042255d))


### Refactoring

* **platform:** retire the local registry port-forward ([#1589](https://github.com/corekraft/kore/issues/1589)) ([1014289](https://github.com/corekraft/kore/commit/1014289d901a289adc2a08fe36d4d08cca81cf9f))
* **platform:** retire the OTLP port-forward and send host telemetry by name ([#1681](https://github.com/corekraft/kore/issues/1681)) ([e7346da](https://github.com/corekraft/kore/commit/e7346da8556d3575bcdcbfcbfcac2237b124d227))


### Documentation

* **platform:** record the platform v1 decisions as ADRs 0147 to 0174 ([#1488](https://github.com/corekraft/kore/issues/1488)) ([317ca92](https://github.com/corekraft/kore/commit/317ca92400f840a16b0a5ea065414ba91cebe565)), closes [#1478](https://github.com/corekraft/kore/issues/1478)

## [0.18.0](https://github.com/corekraft/kore/compare/v0.17.0...v0.18.0) (2026-11-20)


### Features

* **hosts:** resolve platform.kore.local through the platform DNS on the agents VM ([#1467](https://github.com/corekraft/kore/issues/1467)) ([fb0b1da](https://github.com/corekraft/kore/commit/fb0b1daad829bae367a6ddf32afc50fb4568af92))
* **platform:** add an autoscaler to the golden-path workload under autoscaling-defaults ([#1468](https://github.com/corekraft/kore/issues/1468)) ([be84a17](https://github.com/corekraft/kore/commit/be84a1704d51915da5c51e3933239341f0cc68ed)), closes [#1465](https://github.com/corekraft/kore/issues/1465) [#1114](https://github.com/corekraft/kore/issues/1114)
* **platform:** raise the golden-path workload cpu request to 100m ([#1487](https://github.com/corekraft/kore/issues/1487)) ([2da0f0d](https://github.com/corekraft/kore/commit/2da0f0de0f69d8cd5b926f2a9dbca50cd80d11f2))


### Bug fixes

* **hosts:** give the platform DNS link an address so systemd-resolved uses it ([#1471](https://github.com/corekraft/kore/issues/1471)) ([ac0f038](https://github.com/corekraft/kore/commit/ac0f038a534350e77b8614baac93963c2d424b6f))
* **platform:** admit the database port through the gateway's mesh policy ([#1477](https://github.com/corekraft/kore/issues/1477)) ([b72e9a1](https://github.com/corekraft/kore/commit/b72e9a1a113e0da7e4a62ec25abc509e81bc55d0))
* **platform:** make the golden-path scale check wait out the autoscaler's scale-in ([#1475](https://github.com/corekraft/kore/issues/1475)) ([00af587](https://github.com/corekraft/kore/commit/00af58789161eb93f3047e3e50070c2ce9ae3284)), closes [#1474](https://github.com/corekraft/kore/issues/1474) [#1114](https://github.com/corekraft/kore/issues/1114)
* **platform:** mark the database route ready from its Gateway API conditions ([#1473](https://github.com/corekraft/kore/issues/1473)) ([408e6fd](https://github.com/corekraft/kore/commit/408e6fd96920a252803c3a0fa91c525ea6ddb5ce)), closes [#1472](https://github.com/corekraft/kore/issues/1472) [#1225](https://github.com/corekraft/kore/issues/1225)
* **platform:** reach the golden-path load through the shared Gateway ([#1461](https://github.com/corekraft/kore/issues/1461)) ([a31c2e7](https://github.com/corekraft/kore/commit/a31c2e739bd5b17611468c33bd7adba1d59444cf)), closes [#1460](https://github.com/corekraft/kore/issues/1460) [#1114](https://github.com/corekraft/kore/issues/1114)
* **platform:** read the host record from /proc/meminfo on Linux ([#1464](https://github.com/corekraft/kore/issues/1464)) ([6fe6d1e](https://github.com/corekraft/kore/commit/6fe6d1e52ebab8731ce7bc0716687f9d609d383a)), closes [#1462](https://github.com/corekraft/kore/issues/1462) [#1114](https://github.com/corekraft/kore/issues/1114)
* **platform:** refuse the scale check when no autoscaler owns the BFF ([#1466](https://github.com/corekraft/kore/issues/1466)) ([1dbe31e](https://github.com/corekraft/kore/commit/1dbe31e8d36d950b4faa248e2aac53f14eaa3df1)), closes [#1465](https://github.com/corekraft/kore/issues/1465) [#1114](https://github.com/corekraft/kore/issues/1114)

## [0.17.0](https://github.com/corekraft/kore/compare/v0.16.0...v0.17.0) (2026-11-20)


### Features

* **platform:** declare the platform Organization in platform-keycloak ([#1458](https://github.com/corekraft/kore/issues/1458)) ([1fafc04](https://github.com/corekraft/kore/commit/1fafc0467ef1d6409aba549334ea2bc02d834a0f))


### Bug fixes

* **platform:** run the kotlin bff on the ol9 graalvm base for x86-64-v2 hosts ([#1455](https://github.com/corekraft/kore/issues/1455)) ([69a5d0e](https://github.com/corekraft/kore/commit/69a5d0e3581875a2f3c3aeca259a7d97cb3152b7))


### Documentation

* **plan:** record the delivery-stage timer as built and its live proof owed ([#1456](https://github.com/corekraft/kore/issues/1456)) ([4a8e5b3](https://github.com/corekraft/kore/commit/4a8e5b35ef0e2bbe6b57430a5288c66e9a0d1437))
* record the first golden-path load attempt in plan 13 ([#1457](https://github.com/corekraft/kore/issues/1457)) ([8c50da1](https://github.com/corekraft/kore/commit/8c50da133836da72a316d9befb3cbdcd986573ff))

## [0.16.0](https://github.com/corekraft/kore/compare/v0.15.0...v0.16.0) (2026-11-20)


### Features

* **harness:** activate tick-self-update in local ([#1448](https://github.com/corekraft/kore/issues/1448)) ([6cf312d](https://github.com/corekraft/kore/commit/6cf312dfcd608375d4f877e110d8ba279fc791d5))
* **harness:** activate tick-ticket-queue and tick-live-proofs in local ([#1430](https://github.com/corekraft/kore/issues/1430)) ([c383d8d](https://github.com/corekraft/kore/commit/c383d8dea0fdd8f861d641fd7a22800dc59d89e2))
* **harness:** hand live-proof tickets to one live-proof pane ([#1427](https://github.com/corekraft/kore/issues/1427)) ([01dd8d8](https://github.com/corekraft/kore/commit/01dd8d899ea19bb1f91942435f78059fb86e77f7))
* **harness:** let an advisor record a decision on a plain ticket with --issue ([#1438](https://github.com/corekraft/kore/issues/1438)) ([a1aa5cc](https://github.com/corekraft/kore/commit/a1aa5ccc45f1f2a4ab314972f2a81b1688595ba3)), closes [#1435](https://github.com/corekraft/kore/issues/1435)
* **harness:** pull and rebuild a clean main between tick passes ([#1437](https://github.com/corekraft/kore/issues/1437)) ([7b77991](https://github.com/corekraft/kore/commit/7b77991c57fda2e5e29e76565deaea873735a587))
* **harness:** read role identities from a sops store on Linux ([#1440](https://github.com/corekraft/kore/issues/1440)) ([1de4ed2](https://github.com/corekraft/kore/commit/1de4ed2cc89a5ca919f8719a3be466fcb3c91bd1)), closes [#1439](https://github.com/corekraft/kore/issues/1439)
* **harness:** say what a merged ticket waits on ([#1436](https://github.com/corekraft/kore/issues/1436)) ([a9b8def](https://github.com/corekraft/kore/commit/a9b8defa32cdc0b52cde4c43c01fa61724875a54)), closes [#1431](https://github.com/corekraft/kore/issues/1431)
* **harness:** the tick works plain tickets behind tick-ticket-queue ([#1426](https://github.com/corekraft/kore/issues/1426)) ([91f70ff](https://github.com/corekraft/kore/commit/91f70ffd95c86ebec04e88daa529a20dcb90d2e3))
* **infra:** trust the in-cluster registry's CA in the vps k3s role ([#1416](https://github.com/corekraft/kore/issues/1416)) ([99663b1](https://github.com/corekraft/kore/commit/99663b1d28c154b86d9202cd0649df49b5ec418b))
* **platform:** create the vps root CA inside the cluster behind in-cluster-ca ([#1413](https://github.com/corekraft/kore/issues/1413)) ([7e9ef2c](https://github.com/corekraft/kore/commit/7e9ef2c55829c4cfa0378755e9b2cdce8c082eb2))
* **platform:** encrypt local secrets and exports to every age recipient ([#1422](https://github.com/corekraft/kore/issues/1422)) ([cba80c4](https://github.com/corekraft/kore/commit/cba80c46eb4b1de2117c37b8193d853ae4551640))
* **platform:** reach a managed registry over the tailnet through a forward ([#1417](https://github.com/corekraft/kore/issues/1417)) ([31f4bf1](https://github.com/corekraft/kore/commit/31f4bf1c3eb69aadb44d14e61353a2af349c6ab9))
* **platform:** stage the portal install behind portal-staged-install ([#1449](https://github.com/corekraft/kore/issues/1449)) ([d395c89](https://github.com/corekraft/kore/commit/d395c89594071ce5a160dc0bbfba7791cb093fa9))
* **queue:** list the tick's frontier behind the tick-ticket-queue flag ([#1423](https://github.com/corekraft/kore/issues/1423)) ([a5bf4da](https://github.com/corekraft/kore/commit/a5bf4da1435a5c8c2f8326f83551385f96780f47)), closes [#1419](https://github.com/corekraft/kore/issues/1419)


### Bug fixes

* **harness:** encrypt transferred identities to every age key on the host ([#1442](https://github.com/corekraft/kore/issues/1442)) ([1526781](https://github.com/corekraft/kore/commit/15267813e18021bbd52a7858a99fbf3003e8bff4))
* **harness:** ignore untracked files when tick self-update checks the checkout is clean ([#1451](https://github.com/corekraft/kore/issues/1451)) ([9c50dab](https://github.com/corekraft/kore/commit/9c50dabbbe68702518b3539a37df5e146813258b)), closes [#1450](https://github.com/corekraft/kore/issues/1450)
* **harness:** read a Linux host with no battery as on mains ([#1434](https://github.com/corekraft/kore/issues/1434)) ([0a04eaa](https://github.com/corekraft/kore/commit/0a04eaa0fa6074dc2fd7b9a90e5dde422751775b))
* **harness:** read a reviewer verdict whose findings a narrow pane wrapped ([#1447](https://github.com/corekraft/kore/issues/1447)) ([7274090](https://github.com/corekraft/kore/commit/7274090b1d62c2904ffc8df93e7b4ec92c27e8c4))
* **infra:** trust the agent's mkcert CA as root so kore local up needs no sudo ([#1418](https://github.com/corekraft/kore/issues/1418)) ([3203152](https://github.com/corekraft/kore/commit/32031527e57d8c04c1766ec74814131a47dc7ae3)), closes [#1210](https://github.com/corekraft/kore/issues/1210)


### Documentation

* add the 2026-11-20 bottleneck and friction retro ([#1409](https://github.com/corekraft/kore/issues/1409)) ([3c433c2](https://github.com/corekraft/kore/commit/3c433c25f877c5b50fd11459aac8820563d26b73))
* add the 2026-11-20 cost and token retro ([#1414](https://github.com/corekraft/kore/issues/1414)) ([a8a818f](https://github.com/corekraft/kore/commit/a8a818f5858369792e90a76fdf993eb39be2dbfb))
* add the 2026-11-20 determinism retro ([#1410](https://github.com/corekraft/kore/issues/1410)) ([90397d9](https://github.com/corekraft/kore/commit/90397d908405c331e513049230a3687b0b6c181e))
* add the 2026-11-20 general retro ([#1411](https://github.com/corekraft/kore/issues/1411)) ([22a803a](https://github.com/corekraft/kore/commit/22a803a601b09273813cc5f60591344eb92e5b6c))
* add the 2026-11-20 primitives retro ([#1412](https://github.com/corekraft/kore/issues/1412)) ([a05ae9b](https://github.com/corekraft/kore/commit/a05ae9b73a35b2b4edfd3e1f584e878217312c08))
* file idea 0052, the tick works any ready ticket ([#1420](https://github.com/corekraft/kore/issues/1420)) ([719a691](https://github.com/corekraft/kore/commit/719a6914906ad1a7580aeaed22f14dbbc98ec54e))
* file idea 0053, verify tick-ticket-queue in local ([#1425](https://github.com/corekraft/kore/issues/1425)) ([eae70fb](https://github.com/corekraft/kore/commit/eae70fb57326edc3e64864204ceb549eda64f9ed))
* file idea 0054, verify tick-live-proofs in local ([#1429](https://github.com/corekraft/kore/issues/1429)) ([69d49c7](https://github.com/corekraft/kore/commit/69d49c79737633301aee912e871b668ea46c1d14))
* file idea 0055, verify tick-self-update in local ([#1446](https://github.com/corekraft/kore/issues/1446)) ([131aa8f](https://github.com/corekraft/kore/commit/131aa8fafee4abd3f66ed1299dbf0bc439b350a2))
* record the outcomes of twelve harness ideas ([#1452](https://github.com/corekraft/kore/issues/1452)) ([4a55405](https://github.com/corekraft/kore/commit/4a554051a539a378449757feb24f476f32edc25d))

## [0.15.0](https://github.com/corekraft/kore/compare/v0.14.0...v0.15.0) (2026-11-20)


### Features

* **infra:** publish signed configuration charts from main for local proofs ([#1407](https://github.com/corekraft/kore/issues/1407)) ([2f3534a](https://github.com/corekraft/kore/commit/2f3534a7bf402e3a847e5e9597fc59a4986266bc)), closes [#1371](https://github.com/corekraft/kore/issues/1371)
* **infra:** sign in from an auth key and pin gh's credential helper to the shim ([#1402](https://github.com/corekraft/kore/issues/1402)) ([05df623](https://github.com/corekraft/kore/commit/05df62388e559775ee5385e69b76685d6ce514dd))
* **platform:** fetch the main chart lock for a commit with kore local ([#1408](https://github.com/corekraft/kore/issues/1408)) ([0f2807b](https://github.com/corekraft/kore/commit/0f2807b698debd08d7c247dba8764e6ef9c61388))


### Bug fixes

* **local:** name the fix in the lock-check drift verdict ([#1405](https://github.com/corekraft/kore/issues/1405)) ([09f5688](https://github.com/corekraft/kore/commit/09f56887e8929d8b80330e7acfb76e72cb87ac17))


### Documentation

* **platform:** record the flag-matrix revert evidence for [#1355](https://github.com/corekraft/kore/issues/1355) ([#1406](https://github.com/corekraft/kore/issues/1406)) ([356968c](https://github.com/corekraft/kore/commit/356968c0b66b489a9471b7f1802e5db6665a5b6d))

## [0.14.0](https://github.com/corekraft/kore/compare/v0.13.0...v0.14.0) (2026-11-20)


### Features

* **harness:** compare a main-lock proof's chart digests at activation ([#1394](https://github.com/corekraft/kore/issues/1394)) ([aed62e7](https://github.com/corekraft/kore/commit/aed62e74b3552012e43f0307774c030c54d133fa))
* **infra:** run an incus agents vm with herdr, claude code and moshi ([#1392](https://github.com/corekraft/kore/issues/1392)) ([97f8b58](https://github.com/corekraft/kore/commit/97f8b586b8b412b63a66d22edbda913712c30b82))
* **platform:** keep the cutover dark behind platform-dns ([#1395](https://github.com/corekraft/kore/issues/1395)) ([2b2af7f](https://github.com/corekraft/kore/commit/2b2af7fc1dc2eb0f4585e8588cf9eea747e5e4c5))
* **tools:** gate each signing job by its own exact ref ([#1393](https://github.com/corekraft/kore/issues/1393)) ([d3c45c5](https://github.com/corekraft/kore/commit/d3c45c5b097499264df7bf11d3e1c8767322e92e))

## [0.13.0](https://github.com/corekraft/kore/compare/v0.12.0...v0.13.0) (2026-11-20)


### Features

* **infra:** converge the vps host with a pinned ansible playbook ([#1387](https://github.com/corekraft/kore/issues/1387)) ([b46d5af](https://github.com/corekraft/kore/commit/b46d5af3086ab6f2eaad798d22fd95f3e399f2bf))


### Bug fixes

* **platform:** label a route component's namespace before its release waits for admission ([#1389](https://github.com/corekraft/kore/issues/1389)) ([02b7dae](https://github.com/corekraft/kore/commit/02b7dae2c9d24a973cdf8e9484ccf59bea166adf))
* **tools:** allow the ansible pins as mise-only developer tools ([#1391](https://github.com/corekraft/kore/issues/1391)) ([123435d](https://github.com/corekraft/kore/commit/123435d6a67d23b2dd5fee175067cd6be1a12e2c)), closes [#1390](https://github.com/corekraft/kore/issues/1390)


### Documentation

* **ideas:** record the platform-dns live outcome as confirmed in local ([#1383](https://github.com/corekraft/kore/issues/1383)) ([826b627](https://github.com/corekraft/kore/commit/826b62799b734b032538eca5e9c384679a79a9b6))

## [0.12.0](https://github.com/corekraft/kore/compare/v0.11.0...v0.12.0) (2026-11-20)


### Features

* **platform:** route databases by name through a PostgreSQL chart behind database-routes ([#1367](https://github.com/corekraft/kore/issues/1367)) ([e8836e2](https://github.com/corekraft/kore/commit/e8836e2c7e843b560a49c943cf444df10ba77868))
* **platform:** route each database by name with a TLS route behind database-routes ([#1377](https://github.com/corekraft/kore/issues/1377)) ([a38dcd6](https://github.com/corekraft/kore/commit/a38dcd6d998700827ac2b4ac8aeb7280b4edd907))
* **platform:** route OTLP by name to the standard collector receiver behind otlp-route ([#1378](https://github.com/corekraft/kore/issues/1378)) ([27053f1](https://github.com/corekraft/kore/commit/27053f17d7b84affa8f45043524b3f1d3c7b9dc0))


### Bug fixes

* **platform:** retry the Argo CD Application read on a full kubectl stdout buffer ([#1381](https://github.com/corekraft/kore/issues/1381)) ([a645036](https://github.com/corekraft/kore/commit/a6450362e96bdf3140d1d0ff8e5994d9f6b5d11c))


### Documentation

* **ideas:** record the idea 0042 outcome and its follow-up idea ([#1379](https://github.com/corekraft/kore/issues/1379)) ([d3be179](https://github.com/corekraft/kore/commit/d3be179aebe97e5e39fd642bbf26548f0b1d93a2))
* **platform:** narrow platform.organizationId docs to what reads it ([#1376](https://github.com/corekraft/kore/issues/1376)) ([0592e6a](https://github.com/corekraft/kore/commit/0592e6a9f38195c382e61acbb57a85edeed99731))
* **platform:** propose publishing signed configuration charts from main for local proofs ([#1374](https://github.com/corekraft/kore/issues/1374)) ([468958b](https://github.com/corekraft/kore/commit/468958b3f6b4c7c652fed1cbf948234226887d6f))

## [0.11.0](https://github.com/corekraft/kore/compare/v0.10.1...v0.11.0) (2026-11-20)


### Features

* **local:** preflight the chart lock and render delivered charts per flag ([#1351](https://github.com/corekraft/kore/issues/1351)) ([956a591](https://github.com/corekraft/kore/commit/956a591e5b08d1366c1fa3a75fd79829e028e2b2))
* **platform:** add the 5432 passthrough listener behind database-routes ([#1363](https://github.com/corekraft/kore/issues/1363)) ([bf0fa5f](https://github.com/corekraft/kore/commit/bf0fa5fe199c27da9da4a344ad0e5b9e889a875d))
* **platform:** drop a delivered Service's own Gateway when the shared route serves its host ([#1361](https://github.com/corekraft/kore/issues/1361)) ([71cb4b2](https://github.com/corekraft/kore/commit/71cb4b2d83ba493950cf534776e6acaf9843b378)), closes [#1212](https://github.com/corekraft/kore/issues/1212)
* **platform:** let the PostgreSQL composition's role request certificates behind database-routes ([#1366](https://github.com/corekraft/kore/issues/1366)) ([7f88af6](https://github.com/corekraft/kore/commit/7f88af6bc4cf8c40fe6880418c564f2e5f9ca029))
* **platform:** reach the registry by name through a TLS passthrough route ([#1364](https://github.com/corekraft/kore/issues/1364)) ([d82f6e2](https://github.com/corekraft/kore/commit/d82f6e2054abb4e3561cc67d631889726301f34e))
* **platform:** turn platform-shared-gateway on in local after its live proof ([#1360](https://github.com/corekraft/kore/issues/1360)) ([fe952cb](https://github.com/corekraft/kore/commit/fe952cb435537a51df53840cb42261210cc0ec28))


### Bug fixes

* **platform:** label route-bearing namespaces so the shared Gateway admits their routes ([#1352](https://github.com/corekraft/kore/issues/1352)) ([1c5b493](https://github.com/corekraft/kore/commit/1c5b493faca80656180d561379493470002b3442))

## [0.10.1](https://github.com/corekraft/kore/compare/v0.10.0...v0.10.1) (2026-11-19)


### Bug fixes

* **platform:** allow the flag-gated policy components in the config delivery schema ([#1341](https://github.com/corekraft/kore/issues/1341)) ([bd4d033](https://github.com/corekraft/kore/commit/bd4d033d21fdf08d2f94af51d6f192ed0e2c2f5c))
* **platform:** carry the platform wildcard into the kore-platform-config Application ([#1346](https://github.com/corekraft/kore/issues/1346)) ([9a28801](https://github.com/corekraft/kore/commit/9a28801cebcabc63e10f920e64d0645025229dad))
* **platform:** name the Gateway Service overlay port the shared Gateway publishes ([#1348](https://github.com/corekraft/kore/issues/1348)) ([11f2d71](https://github.com/corekraft/kore/commit/11f2d7161b497accca126a3849c818b43efef88d))
* **platform:** permit the hostname-ownership constraint kind in the config delivery project ([#1344](https://github.com/corekraft/kore/issues/1344)) ([a58282a](https://github.com/corekraft/kore/commit/a58282a944f7c83772932b492ccd88a67b75d86c))

## [0.10.0](https://github.com/corekraft/kore/compare/v0.9.0...v0.10.0) (2026-11-19)


### Features

* **policy:** add the hostname-ownership constraint in dryrun ([#1332](https://github.com/corekraft/kore/issues/1332)) ([95ee123](https://github.com/corekraft/kore/commit/95ee12308f9647ce8c34493e8d7cd1de0b25fd97))
* **policy:** read hostname-ownership zones from the Organization API behind the flag ([#1339](https://github.com/corekraft/kore/issues/1339)) ([ad4c81a](https://github.com/corekraft/kore/commit/ad4c81a6f429b8d2fb59e1378c4c9c24d6ee5e6f))

## [0.9.0](https://github.com/corekraft/kore/compare/v0.8.0...v0.9.0) (2026-11-19)


### Features

* **cli:** add kore dns install and uninstall for the host resolver file ([#1333](https://github.com/corekraft/kore/issues/1333)) ([dc84648](https://github.com/corekraft/kore/commit/dc84648fcc74442d6f24704c0400ab52f4de01a3))
* **cli:** make kore local up install or refresh the resolver file behind platform-dns ([#1337](https://github.com/corekraft/kore/issues/1337)) ([76f492d](https://github.com/corekraft/kore/commit/76f492d37fbbff63466647a347ac1c22fcd04ef8))
* **cluster:** publish k3d host ports on loopback and refuse address drift ([#1319](https://github.com/corekraft/kore/issues/1319)) ([21d7336](https://github.com/corekraft/kore/commit/21d733603f2ad116be88288a5a0fab9e3f1c5fc8))
* **cluster:** publish the k3d API port on the loopback address ([#1325](https://github.com/corekraft/kore/issues/1325)) ([ff8119a](https://github.com/corekraft/kore/commit/ff8119aadda99b3bccfc3954f9598bc13273d165))
* **cluster:** refuse kore local up when a mapped host port is taken ([#1326](https://github.com/corekraft/kore/issues/1326)) ([f83ddf6](https://github.com/corekraft/kore/commit/f83ddf602751582f0684eb5ed4b29abad14345a8))
* **cluster:** support a tcp or udp protocol on published k3d ports ([#1324](https://github.com/corekraft/kore/issues/1324)) ([0a3eeb5](https://github.com/corekraft/kore/commit/0a3eeb5bf4b42da63ef33895b6b27b8e44a28336))
* **harness:** act as the owner for writers and mint the judge from an app behind owner-writer ([#933](https://github.com/corekraft/kore/issues/933)) ([42e882f](https://github.com/corekraft/kore/commit/42e882f35fc436dd0159fb965e847f873f2139a1))
* **harness:** add harness wait over pull requests and sessions ([#954](https://github.com/corekraft/kore/issues/954)) ([46cf82e](https://github.com/corekraft/kore/commit/46cf82ea546eebe659c3c873ccfd6ca17de19e1c))
* **harness:** add orchestrate tick behind the orchestrator-tick flag ([#929](https://github.com/corekraft/kore/issues/929)) ([e03b035](https://github.com/corekraft/kore/commit/e03b0350451ca5c6b0b15edc46df653d48d8414c)), closes [#871](https://github.com/corekraft/kore/issues/871)
* **harness:** add pr checks with a bounded --wait ([#881](https://github.com/corekraft/kore/issues/881)) ([52cb74f](https://github.com/corekraft/kore/commit/52cb74fffe196b272c502e5259a1e7bc7b6f2860)), closes [#863](https://github.com/corekraft/kore/issues/863)
* **harness:** add the advisor agent definition on Opus ([#909](https://github.com/corekraft/kore/issues/909)) ([7eb8b09](https://github.com/corekraft/kore/commit/7eb8b09a2339b5a1a3f3b383d4f84c564de20488)), closes [#860](https://github.com/corekraft/kore/issues/860)
* **harness:** add the decision tool behind the decision-advisor flag ([#905](https://github.com/corekraft/kore/issues/905)) ([9d7c641](https://github.com/corekraft/kore/commit/9d7c641533b82cef842d0e3e0fb549a9e1ffaca0)), closes [#860](https://github.com/corekraft/kore/issues/860)
* **harness:** add the read-only judgment role and its guard registration ([#957](https://github.com/corekraft/kore/issues/957)) ([740bfad](https://github.com/corekraft/kore/commit/740bfad98f5999e2eaa919faae15ec0d74f1102e))
* **harness:** add the weekly token ceiling key and the plan-weighted token function ([#1077](https://github.com/corekraft/kore/issues/1077)) ([e78bb64](https://github.com/corekraft/kore/commit/e78bb64718728e3ff64d72e5cc30a11b1f79224f))
* **harness:** add wrong-statement to the send-back categories ([#1120](https://github.com/corekraft/kore/issues/1120)) ([73b3a7c](https://github.com/corekraft/kore/commit/73b3a7c13f3b6a9a21a26a309b7cfc08a60e36f7))
* **harness:** allow seven reads for read-only roles by exact argv shape ([#922](https://github.com/corekraft/kore/issues/922)) ([d03a03f](https://github.com/corekraft/kore/commit/d03a03f493cd6018188d71d4b2d2a027d3a53926))
* **harness:** audit a closing keyword beside an idea in pr check and the precheck ([#1075](https://github.com/corekraft/kore/issues/1075)) ([65d6177](https://github.com/corekraft/kore/commit/65d6177b009a086be8b27c915a6d035ac12ce357)), closes [#1054](https://github.com/corekraft/kore/issues/1054)
* **harness:** check a judgment pane's plan whole before the tick acts on it ([#951](https://github.com/corekraft/kore/issues/951)) ([5381912](https://github.com/corekraft/kore/commit/5381912131bf169a8c2c3d2e721d1048bd49d03e))
* **harness:** check a writer's own pull request before it reports done ([#893](https://github.com/corekraft/kore/issues/893)) ([c67dc58](https://github.com/corekraft/kore/commit/c67dc588322542254c36af96aeef577abb420939)), closes [#842](https://github.com/corekraft/kore/issues/842)
* **harness:** compare the Haiku and Sonnet arms with a seeded interval per stratum ([#1166](https://github.com/corekraft/kore/issues/1166)) ([ed9a20c](https://github.com/corekraft/kore/commit/ed9a20c0b30a659682208d10a43fadf3bd8a82d9))
* **harness:** confirm a wrapped message behind signed-main-sends ([#950](https://github.com/corekraft/kore/issues/950)) ([6a27dd5](https://github.com/corekraft/kore/commit/6a27dd55485d4048fbe1ca55349c38e5b319c0be)), closes [#942](https://github.com/corekraft/kore/issues/942)
* **harness:** count bare comments and herdr sends by role sessions in the retro scan ([#907](https://github.com/corekraft/kore/issues/907)) ([29535e4](https://github.com/corekraft/kore/commit/29535e42f84dcabcac4bb4f2ca8d80d6bebc7cba))
* **harness:** count each compaction of a session from the compact session-start record ([#1165](https://github.com/corekraft/kore/issues/1165)) ([c7c93a3](https://github.com/corekraft/kore/commit/c7c93a3a7a659a0018c31a17b6b6e6bbbf36d72e))
* **harness:** count in-process subagent launches in the retro scan ([#880](https://github.com/corekraft/kore/issues/880)) ([dc1c16a](https://github.com/corekraft/kore/commit/dc1c16a6c343256d3d0b77869d863d6cb1eba9d7))
* **harness:** count the owner's overturns and the advisor's quality figures ([#862](https://github.com/corekraft/kore/issues/862)) ([#968](https://github.com/corekraft/kore/issues/968)) ([fb0e46a](https://github.com/corekraft/kore/commit/fb0e46a48ceae3bf56c5b70b158388ca6d280b88))
* **harness:** count writer follow-ups per writer session by sender in the flow report ([#910](https://github.com/corekraft/kore/issues/910)) ([190d9a9](https://github.com/corekraft/kore/commit/190d9a924611f17368fa4ac81aa8244d99652f0b)), closes [#835](https://github.com/corekraft/kore/issues/835)
* **harness:** detect stalled panes from two sources ([#854](https://github.com/corekraft/kore/issues/854)) ([#928](https://github.com/corekraft/kore/issues/928)) ([3439a8f](https://github.com/corekraft/kore/commit/3439a8fc2fb6196edd1d563f8a756b196efc87dd))
* **harness:** draw writers launched with only an effort flag at the window effort ([#1074](https://github.com/corekraft/kore/issues/1074)) ([83c8207](https://github.com/corekraft/kore/commit/83c8207fe5cf388621be8aced710e433dace992d)), closes [#1066](https://github.com/corekraft/kore/issues/1066)
* **harness:** exempt a pane waiting on an open reserved question ([#854](https://github.com/corekraft/kore/issues/854)) ([#981](https://github.com/corekraft/kore/issues/981)) ([9c92021](https://github.com/corekraft/kore/commit/9c920219e90e94d3d05a4b729d473a4d82700b1e))
* **harness:** expose guardBlocksByRule in the flow report ([#984](https://github.com/corekraft/kore/issues/984)) ([#988](https://github.com/corekraft/kore/issues/988)) ([504cf2d](https://github.com/corekraft/kore/commit/504cf2d32955f2adf43835de0931d5566dab5b31))
* **harness:** give role panes no plan session brief ([#888](https://github.com/corekraft/kore/issues/888)) ([6274e34](https://github.com/corekraft/kore/commit/6274e344e4bffdfe16a8d3546a2faa7c0cb9c5ea)), closes [#848](https://github.com/corekraft/kore/issues/848)
* **harness:** give the advisor pane the kore-orchestrator App's token ([#915](https://github.com/corekraft/kore/issues/915)) ([c9b7807](https://github.com/corekraft/kore/commit/c9b780729f707f7ead0f0ed657ba00593509a64a))
* **harness:** give the Reviewer and orchestrator Apps their own tokens ([#892](https://github.com/corekraft/kore/issues/892)) ([4efdc93](https://github.com/corekraft/kore/commit/4efdc939c6d2c51f0052ceab7c6963b677c775ee)), closes [#857](https://github.com/corekraft/kore/issues/857)
* **harness:** hold tick starts on battery, load and a live run ([#949](https://github.com/corekraft/kore/issues/949)) ([ad1c6b9](https://github.com/corekraft/kore/commit/ad1c6b9045a180a3f582369c5d1ab6f85531935f))
* **harness:** join each merged change to its first launch's tier and count the unjoinable ([#1079](https://github.com/corekraft/kore/issues/1079)) ([da75663](https://github.com/corekraft/kore/commit/da75663e074c06a731540cb30635d6670951321d))
* **harness:** keep a pane result summary in session wait ([#947](https://github.com/corekraft/kore/issues/947)) ([def242e](https://github.com/corekraft/kore/commit/def242eb4010d737a0c2ea7bb9caf518d89d84c2))
* **harness:** label each main-session stretch with its setup from recorded facts ([#1252](https://github.com/corekraft/kore/issues/1252)) ([40d730e](https://github.com/corekraft/kore/commit/40d730e4d4d5a63bebcbe683c551799bcfabd4d7))
* **harness:** let a writer ask for help on a gated command behind gated-help-exempt ([#1023](https://github.com/corekraft/kore/issues/1023)) ([898af68](https://github.com/corekraft/kore/commit/898af6882c47f76b02168da2ede41f963954e506))
* **harness:** let an outcome record an owner waiver as the proof for a flag ([#1266](https://github.com/corekraft/kore/issues/1266)) ([0ac960c](https://github.com/corekraft/kore/commit/0ac960c37b6d1f3790df4b7b941c3585ab9a9085))
* **harness:** let decision ask and judge send-back read their text from a file ([#1014](https://github.com/corekraft/kore/issues/1014)) ([7b2da77](https://github.com/corekraft/kore/commit/7b2da776a4c7f4f59b67d0208dc9fa3fa96e4b6a)), closes [#982](https://github.com/corekraft/kore/issues/982)
* **harness:** let harness wait return when an idea's state changes ([#1080](https://github.com/corekraft/kore/issues/1080)) ([8a17e5b](https://github.com/corekraft/kore/commit/8a17e5b3746ba092ec9d77cadd43d0ea8e4d8607)), closes [#1033](https://github.com/corekraft/kore/issues/1033)
* **harness:** let pr open read its body from --body-file ([#996](https://github.com/corekraft/kore/issues/996)) ([cb5f3ea](https://github.com/corekraft/kore/commit/cb5f3ea73c97bb93b0a3d4a797c021b8158da761)), closes [#974](https://github.com/corekraft/kore/issues/974)
* **harness:** link a pull request to its writer when pr open runs ([#1018](https://github.com/corekraft/kore/issues/1018)) ([d0ed9d9](https://github.com/corekraft/kore/commit/d0ed9d9d3c67ddbcea09a5d743675a24dcd4cebe)), closes [#1000](https://github.com/corekraft/kore/issues/1000)
* **harness:** list judgment panes over the 60k context limit in the flow report ([#960](https://github.com/corekraft/kore/issues/960)) ([e6c0d8c](https://github.com/corekraft/kore/commit/e6c0d8ce3bafc1e7ae0c89d0fd6142c15fc9aac1))
* **harness:** make the writer window's share and length settable ([#1017](https://github.com/corekraft/kore/issues/1017)) ([29f57e7](https://github.com/corekraft/kore/commit/29f57e7982e683d99e02b830351c40c0a74941ca)), closes [#1002](https://github.com/corekraft/kore/issues/1002)
* **harness:** measure attribution over role sessions with the no-role share ([#896](https://github.com/corekraft/kore/issues/896)) ([ff946dd](https://github.com/corekraft/kore/commit/ff946dd84a07821153e1013f3e19efcbfee0894b)), closes [#828](https://github.com/corekraft/kore/issues/828)
* **harness:** measure passed reviews later sent back for a rule break ([#914](https://github.com/corekraft/kore/issues/914)) ([c0ca742](https://github.com/corekraft/kore/commit/c0ca742bd4af7219688717865b51f21a3ec9c87a)), closes [#851](https://github.com/corekraft/kore/issues/851)
* **harness:** name a behind pull request and the next step when judge merge refuses it ([#990](https://github.com/corekraft/kore/issues/990)) ([baef14d](https://github.com/corekraft/kore/commit/baef14d1ad6dd975494ee2c40fef65f5f0534a34))
* **harness:** persist the tick's work plan and start its pieces ([#975](https://github.com/corekraft/kore/issues/975)) ([6a168b6](https://github.com/corekraft/kore/commit/6a168b60910ab7045c7db971b8f4222a3291cfb2)), closes [#794](https://github.com/corekraft/kore/issues/794)
* **harness:** post reserved questions at once and digest them daily ([#963](https://github.com/corekraft/kore/issues/963)) ([4ad3304](https://github.com/corekraft/kore/commit/4ad3304657b5520776f95924e36dc7f2d13d5eab))
* **harness:** price the main session by its recorded model in the flow report ([#1190](https://github.com/corekraft/kore/issues/1190)) ([e869775](https://github.com/corekraft/kore/commit/e869775f654123b885332e66eb1ca4dc75ec5b6b))
* **harness:** print a session's latest prompt size against the compaction cap ([#1078](https://github.com/corekraft/kore/issues/1078)) ([613936c](https://github.com/corekraft/kore/commit/613936c704723b5f32e7cb4007e3e3a1aeb0a155))
* **harness:** re-review a sample of passed pull requests each window ([#930](https://github.com/corekraft/kore/issues/930)) ([ca269b9](https://github.com/corekraft/kore/commit/ca269b92248dcd4b646f9f1d8d7354880ecfee7d))
* **harness:** read only randomized launches at the window effort in the arm comparison ([#1169](https://github.com/corekraft/kore/issues/1169)) ([ff9c11c](https://github.com/corekraft/kore/commit/ff9c11cf5ac155ac6cede6c7fbfb0923244ea286))
* **harness:** read the other share on categorised send-backs and gate it on a minimum sample ([#1251](https://github.com/corekraft/kore/issues/1251)) ([f8542db](https://github.com/corekraft/kore/commit/f8542dbd0d5310fee9642aa3c44d7c9b7a984b76))
* **harness:** read writer cost per idea from the pr.linked idea ([#1196](https://github.com/corekraft/kore/issues/1196)) ([5c4be10](https://github.com/corekraft/kore/commit/5c4be1007a3c0e681322b0fe9bf3776d899a5da6))
* **harness:** record a reason category on every judge send-back ([#884](https://github.com/corekraft/kore/issues/884)) ([dd3942e](https://github.com/corekraft/kore/commit/dd3942ea79e3869dc116736dfb93ea2505b2613f)), closes [#839](https://github.com/corekraft/kore/issues/839)
* **harness:** record a writer's idea labels as session.labelled events ([#1060](https://github.com/corekraft/kore/issues/1060)) ([8b89781](https://github.com/corekraft/kore/commit/8b89781b94a8319fe7f2052b1d0d00fe1bf32193)), closes [#1004](https://github.com/corekraft/kore/issues/1004)
* **harness:** record each principles-review verdict in the ledger when review post runs ([#1164](https://github.com/corekraft/kore/issues/1164)) ([99837f7](https://github.com/corekraft/kore/commit/99837f7d0056648b0ab4123ad7f6a361fd7828e2))
* **harness:** record every question put to the owner ([#885](https://github.com/corekraft/kore/issues/885)) ([baad6aa](https://github.com/corekraft/kore/commit/baad6aa85b2bc59f95e5c463bd34648bf99e59e1))
* **harness:** record finishes and count undetected ones ([#903](https://github.com/corekraft/kore/issues/903)) ([2861529](https://github.com/corekraft/kore/commit/28615296ccd1ca30b85a2bf069d2a0b7490d3031)), closes [#853](https://github.com/corekraft/kore/issues/853)
* **harness:** record the effort on the session launch event ([#1055](https://github.com/corekraft/kore/issues/1055)) ([ddb9f7a](https://github.com/corekraft/kore/commit/ddb9f7a28f43dc762af444d6ca3cf61f04aa98c5)), closes [#1003](https://github.com/corekraft/kore/issues/1003)
* **harness:** record the largest prompt and the over-cap count in the split reading ([#1073](https://github.com/corekraft/kore/issues/1073)) ([0a86b93](https://github.com/corekraft/kore/commit/0a86b93515f688913b9266077e4153f482f98af0)), closes [#1032](https://github.com/corekraft/kore/issues/1032)
* **harness:** record the main session's figures in the retro scan ([#948](https://github.com/corekraft/kore/issues/948)) ([0b372fd](https://github.com/corekraft/kore/commit/0b372fdd4eec67c32016a70a5cab5a43d3784dda))
* **harness:** record the priced token split in the stop hook ([#1022](https://github.com/corekraft/kore/issues/1022)) ([87a4b6f](https://github.com/corekraft/kore/commit/87a4b6f8237a2546c025b3d4615de586282e8f8f))
* **harness:** record the pull request's idea, or none, on pr.linked ([#1125](https://github.com/corekraft/kore/issues/1125)) ([54ac91b](https://github.com/corekraft/kore/commit/54ac91b355042c851eff60be454baf4818dec10a))
* **harness:** replay the calls a guard change newly allows ([#890](https://github.com/corekraft/kore/issues/890)) ([b2bef31](https://github.com/corekraft/kore/commit/b2bef312b225a0d7d7d1bfd9835ee697f3050dd3))
* **harness:** report send-backs and lead time per merged change ([#921](https://github.com/corekraft/kore/issues/921)) ([24b2abf](https://github.com/corekraft/kore/commit/24b2abf5c82fbbe86010e3a9a205f980f6759d8e))
* **harness:** report the file-length audit item in pr check and the precheck ([#1061](https://github.com/corekraft/kore/issues/1061)) ([a6506ac](https://github.com/corekraft/kore/commit/a6506ac973c007e6cd9193ddeaba3ed57d630d59)), closes [#1052](https://github.com/corekraft/kore/issues/1052)
* **harness:** report the main session's handover count in the flow report ([#1063](https://github.com/corekraft/kore/issues/1063)) ([fd9d3e3](https://github.com/corekraft/kore/commit/fd9d3e36ded34d4e89ad3eb10c95abfade7199e3))
* **harness:** report tokens by stage and per merged change ([#923](https://github.com/corekraft/kore/issues/923)) ([dee988c](https://github.com/corekraft/kore/commit/dee988c9c1324dff8e7aa4d59a4bcce16f4505cc))
* **harness:** report tokens per merged change with a trailing average ([#899](https://github.com/corekraft/kore/issues/899)) ([fde3ebc](https://github.com/corekraft/kore/commit/fde3ebcd8dfd3e88f1c1c8b8d15711cca199216d)), closes [#829](https://github.com/corekraft/kore/issues/829)
* **harness:** report type casts in added lines in pr check and the precheck ([#1072](https://github.com/corekraft/kore/issues/1072)) ([e68b9a9](https://github.com/corekraft/kore/commit/e68b9a9738b234ce95900576aae31ff6fc981d3f)), closes [#1053](https://github.com/corekraft/kore/issues/1053)
* **harness:** report writer cost per merged change by tier ([#925](https://github.com/corekraft/kore/issues/925)) ([1524fa6](https://github.com/corekraft/kore/commit/1524fa6c4ce45f7e9e6abc8d899dd708f906e8f3)), closes [#868](https://github.com/corekraft/kore/issues/868)
* **harness:** retro scan proposes removals on enough days or sessions ([#898](https://github.com/corekraft/kore/issues/898)) ([2f3a28e](https://github.com/corekraft/kore/commit/2f3a28e5b3a1215e9fdec5eda656036284508e3d)), closes [#867](https://github.com/corekraft/kore/issues/867)
* **harness:** route a question to the advisor or the owner, fail closed ([#962](https://github.com/corekraft/kore/issues/962)) ([78f88de](https://github.com/corekraft/kore/commit/78f88de6a02aef91e79f88c26013e10e68999a9e))
* **harness:** run the tick in a loop with a heartbeat ([#956](https://github.com/corekraft/kore/issues/956)) ([9b6dc1b](https://github.com/corekraft/kore/commit/9b6dc1bc722632ea7a945e50a830061c0679a2e2))
* **harness:** sample default writer launches onto Sonnet in a dated window ([#889](https://github.com/corekraft/kore/issues/889)) ([9c754e7](https://github.com/corekraft/kore/commit/9c754e7a199e99d3e6d620c9e2d69157ee025772)), closes [#869](https://github.com/corekraft/kore/issues/869)
* **harness:** show all-in cost per merged change by first-launch tier ([#1124](https://github.com/corekraft/kore/issues/1124)) ([b586f95](https://github.com/corekraft/kore/commit/b586f956ff2862b614a3032bb8a4549b515b0bef))
* **harness:** show failed review rounds and review coverage per writer tier in the flow report ([#1254](https://github.com/corekraft/kore/issues/1254)) ([3ee1460](https://github.com/corekraft/kore/commit/3ee1460f454865cc45cf42293fb9efd894458501))
* **harness:** show plan-weighted shares of the weekly ceiling per agent, change and idea ([#1253](https://github.com/corekraft/kore/issues/1253)) ([afb6395](https://github.com/corekraft/kore/commit/afb639542c1b22d78eb0c4ae3f247c2deff5d680))
* **harness:** show review violations by rule and the Haiku-Sonnet break-even in the flow report ([#1255](https://github.com/corekraft/kore/issues/1255)) ([05b2708](https://github.com/corekraft/kore/commit/05b270829365eb19b7e3ad400b3a55ffb12f84ed))
* **harness:** show rework, owner minutes and prompt size beside each tier's cost ([#1147](https://github.com/corekraft/kore/issues/1147)) ([bb7d452](https://github.com/corekraft/kore/commit/bb7d4525df3a2ad50a8125c046e1833b965ebae7))
* **harness:** show send-backs by category per writer tier, with an unlinked row ([#1183](https://github.com/corekraft/kore/issues/1183)) ([452ad08](https://github.com/corekraft/kore/commit/452ad08286b4aa65e9ea92e5b4fda6a057701817))
* **harness:** show token cost beside waiting time per agent, per PR and per idea ([#1019](https://github.com/corekraft/kore/issues/1019)) ([#1189](https://github.com/corekraft/kore/issues/1189)) ([061908d](https://github.com/corekraft/kore/commit/061908d0d636d7da7e67d38513621a24141d6923))
* **harness:** sign session send and notify with the sender line ([#897](https://github.com/corekraft/kore/issues/897)) ([37f420d](https://github.com/corekraft/kore/commit/37f420d0048391ac2a175b4e9c2395308c895edc)), closes [#834](https://github.com/corekraft/kore/issues/834)
* **harness:** skip the zsh glob and equals rules under a verified bash, behind a flag ([#953](https://github.com/corekraft/kore/issues/953)) ([804da43](https://github.com/corekraft/kore/commit/804da43f174492fdd73eb33ef7dfd3f0d71eb133))
* **harness:** split the flow report's tier figures at a date ([#1250](https://github.com/corekraft/kore/issues/1250)) ([95c7838](https://github.com/corekraft/kore/commit/95c78382b2fb59604ea8dbb49889de69046f1618))
* **harness:** split undetected finishes, add p90 lag, relabel silent sessions ([#1249](https://github.com/corekraft/kore/issues/1249)) ([bd000dd](https://github.com/corekraft/kore/commit/bd000dd3a69c2c36180441d0054085d837f70d83)), closes [#1090](https://github.com/corekraft/kore/issues/1090)
* **harness:** stamp the derived stage on every launch event ([#882](https://github.com/corekraft/kore/issues/882)) ([8f146a1](https://github.com/corekraft/kore/commit/8f146a115e6858dae0cface47181a450b04568df))
* **harness:** start ledger poll-herdr in the background at each session start ([#1119](https://github.com/corekraft/kore/issues/1119)) ([e6f3b84](https://github.com/corekraft/kore/commit/e6f3b843b31a820dd5c8487350d53971716951af))
* **harness:** start one writer for a judgment re-brief, dark behind orchestrator-tick ([#961](https://github.com/corekraft/kore/issues/961)) ([4f927bd](https://github.com/corekraft/kore/commit/4f927bd3bbc516eb4bd8c374582f42ebb4735130)), closes [#874](https://github.com/corekraft/kore/issues/874)
* **harness:** tell a writer once to merge origin/main when its PR conflicts or is behind ([#1168](https://github.com/corekraft/kore/issues/1168)) ([7f8cfec](https://github.com/corekraft/kore/commit/7f8cfec2b63019ac9a42969060382c4db9481285)), closes [#980](https://github.com/corekraft/kore/issues/980)
* **harness:** tell the attended pane once of an open reserved question ([#1123](https://github.com/corekraft/kore/issues/1123)) ([13f4020](https://github.com/corekraft/kore/commit/13f4020916831769a3f77d260c09095851ff436a)), closes [#1058](https://github.com/corekraft/kore/issues/1058)
* **harness:** tell the attended pane once when an idea needs a person ([#1062](https://github.com/corekraft/kore/issues/1062)) ([8b29017](https://github.com/corekraft/kore/commit/8b29017dbd4073c7ee8398f7deae94ca4a224212))
* **harness:** treat the footprint and ingress measurement helpers as developer tooling ([#1280](https://github.com/corekraft/kore/issues/1280)) ([27b6a29](https://github.com/corekraft/kore/commit/27b6a298be90a6f9914da89ef8dfaaa171d1d92f))
* **harness:** turn owner-writer on in local ([#945](https://github.com/corekraft/kore/issues/945)) ([386bbab](https://github.com/corekraft/kore/commit/386bbabdd0f0167fefcd65f5aa476f1191b3285d))
* **harness:** warn and record a spawn that names no idea ([#883](https://github.com/corekraft/kore/issues/883)) ([2926205](https://github.com/corekraft/kore/commit/29262050dea546bc26b366a3f72c3402a803f17d))
* **harness:** warn when a guardrail approval carries a sender line ([#895](https://github.com/corekraft/kore/issues/895)) ([3f69444](https://github.com/corekraft/kore/commit/3f694449f3b268cdb0ccb266b8c3c293abce4ce3)), closes [#837](https://github.com/corekraft/kore/issues/837)
* **harness:** warn when an idea's primary metric is shared ([#866](https://github.com/corekraft/kore/issues/866)) ([#932](https://github.com/corekraft/kore/issues/932)) ([2bf37e1](https://github.com/corekraft/kore/commit/2bf37e1061300d42b1f1933afb9a1898f7bc0b57)), closes [#823](https://github.com/corekraft/kore/issues/823)
* **harness:** wire the tick to the judgment panes, dark behind orchestrator-tick ([#958](https://github.com/corekraft/kore/issues/958)) ([253e7de](https://github.com/corekraft/kore/commit/253e7de8da1aefea0c7fef7602ad2b5b678f4587)), closes [#873](https://github.com/corekraft/kore/issues/873)
* **harness:** write and read a sender line on review verdicts ([#891](https://github.com/corekraft/kore/issues/891)) ([81d7994](https://github.com/corekraft/kore/commit/81d7994112839870ee103b48eea6eee672467b40))
* **harness:** write the sender line on every other harness post ([#894](https://github.com/corekraft/kore/issues/894)) ([71c75de](https://github.com/corekraft/kore/commit/71c75deb9f4ba9ed357558c144f89924fd910786)), closes [#833](https://github.com/corekraft/kore/issues/833)
* **platform:** add a breach verdict to the footprint measurement ([#1271](https://github.com/corekraft/kore/issues/1271)) ([0d10c43](https://github.com/corekraft/kore/commit/0d10c43c75fb257edcf94afa38d519ec8f0baa0c))
* **platform:** add the delivery-stage timer as a live test task ([#1299](https://github.com/corekraft/kore/issues/1299)) ([d580608](https://github.com/corekraft/kore/commit/d580608c06b74a1a19852b2274fc735eef936706))
* **platform:** add the platform-dns chart and pinned image behind the platform-dns flag ([#1315](https://github.com/corekraft/kore/issues/1315)) ([7833ffd](https://github.com/corekraft/kore/commit/7833ffd7572c38b5406e5cbe27ac547a2815cd05))
* **platform:** add the shared Gateway's wildcard behind platform-shared-gateway ([#1328](https://github.com/corekraft/kore/issues/1328)) ([5f038e7](https://github.com/corekraft/kore/commit/5f038e7ce184db8379cb4da4356334b9e1ce2d7b))
* **platform:** admit routes to the shared Gateway only from platform-labelled namespaces ([#1330](https://github.com/corekraft/kore/issues/1330)) ([bdb469d](https://github.com/corekraft/kore/commit/bdb469ddaad750a8b852fd9a67cc17c5a7f76839)), closes [#1207](https://github.com/corekraft/kore/issues/1207)
* **platform:** attach portal and golden-path routes to the shared Gateway ([#1329](https://github.com/corekraft/kore/issues/1329)) ([5de2ead](https://github.com/corekraft/kore/commit/5de2ead3e9d28d312f784dba351eef518134d08c))
* **platform:** cap the service name at 51 characters and require a leading letter ([#1275](https://github.com/corekraft/kore/issues/1275)) ([2273f6e](https://github.com/corekraft/kore/commit/2273f6ee9cbd5e5d79c1d61af9a24718f2171bcb))
* **platform:** derive registered Service names and pass them to service-observability ([#1277](https://github.com/corekraft/kore/issues/1277)) ([56e640a](https://github.com/corekraft/kore/commit/56e640aacb97497a78c5fc5861ded440eb8aab8e))
* **platform:** forward fired Service alerts from the metrics store to Grafana under platform-portal ([#1278](https://github.com/corekraft/kore/issues/1278)) ([28efd96](https://github.com/corekraft/kore/commit/28efd96deee148187bc6ed6c1b1bf1141fa30c2e))
* **platform:** load the default Service dashboards through a Grafana sidecar under platform-portal ([#1276](https://github.com/corekraft/kore/issues/1276)) ([12f52cc](https://github.com/corekraft/kore/commit/12f52cc547723025364b461646395190405471c0)), closes [#1236](https://github.com/corekraft/kore/issues/1236)
* **platform:** make the platform domain and organization id one validated environment field ([#1298](https://github.com/corekraft/kore/issues/1298)) ([5c0ddb4](https://github.com/corekraft/kore/commit/5c0ddb4b3b8d9ea0e0051b827a503dcf01215e5a))
* **platform:** publish the platform dns on loopback port 1053 ([#1327](https://github.com/corekraft/kore/issues/1327)) ([ac54f1d](https://github.com/corekraft/kore/commit/ac54f1d8358524d7eef39c220d13ed46816adea2))
* **platform:** record host load, swap, free memory and agent panes in the ingress measurement ([#1272](https://github.com/corekraft/kore/issues/1272)) ([0b987a7](https://github.com/corekraft/kore/commit/0b987a7b1219b66e911284803bb77a1a2d018b87))
* **platform:** resolve platform names in pods and trust the local CA ([#1336](https://github.com/corekraft/kore/issues/1336)) ([613f08d](https://github.com/corekraft/kore/commit/613f08d396e567ce9335765b06fdfe3c622fecf1))
* **platform:** turn automatic-approval back off in local after the proof approval ([#1261](https://github.com/corekraft/kore/issues/1261)) ([03a28ce](https://github.com/corekraft/kore/commit/03a28ce5b022f27d7d7cab71e547b142e568aa33))
* **platform:** turn on automatic-approval in local and file the proof idea ([#1260](https://github.com/corekraft/kore/issues/1260)) ([2b9cccf](https://github.com/corekraft/kore/commit/2b9cccfc13cba70bd8f33491a08c309ed1d47be3))
* **platform:** turn on automatic-retro in local for the closed-loop proof ([#1257](https://github.com/corekraft/kore/issues/1257)) ([7a1b5fb](https://github.com/corekraft/kore/commit/7a1b5fb4f85a3533e30b2368a095e0184d1445bc))
* **platform:** turn on automatic-revert in local for the closed-loop proof ([#1264](https://github.com/corekraft/kore/issues/1264)) ([7529196](https://github.com/corekraft/kore/commit/75291967bec4ae75961b4f3bc914b721740ef8d0))
* **platform:** turn on autoscaling-defaults in local after its live run ([#1282](https://github.com/corekraft/kore/issues/1282)) ([39a9055](https://github.com/corekraft/kore/commit/39a905597a382d37dbfe9a628ae29fa396cd08d6))
* **platform:** turn on decision-advisor in local ([#918](https://github.com/corekraft/kore/issues/918)) ([9ddbcd2](https://github.com/corekraft/kore/commit/9ddbcd2cab8aba22677964e4f31f96afb8c2596e))
* **platform:** turn on gated-help-exempt in local ([#1127](https://github.com/corekraft/kore/issues/1127)) ([3afb6e2](https://github.com/corekraft/kore/commit/3afb6e2468abeb1592546caa0aa5f4390c4c8e6e))
* **platform:** turn on local-image-reuse in local ([#791](https://github.com/corekraft/kore/issues/791)) ([d9e0664](https://github.com/corekraft/kore/commit/d9e0664dde60e623dd5f2635f6a604f5cfb93c6a)), closes [#344](https://github.com/corekraft/kore/issues/344)
* **platform:** turn on main-session-figures in local ([#1085](https://github.com/corekraft/kore/issues/1085)) ([60ced03](https://github.com/corekraft/kore/commit/60ced039fbcb8d4224fb4c23c5288f8e604c1e05))
* **platform:** turn on main-session-wait in local ([#1096](https://github.com/corekraft/kore/issues/1096)) ([eec0f3a](https://github.com/corekraft/kore/commit/eec0f3a460135398567cba5971cae7f9c13a7ba1))
* **platform:** turn on pane-result-summary in local ([#1098](https://github.com/corekraft/kore/issues/1098)) ([9e47751](https://github.com/corekraft/kore/commit/9e47751199f8a05e3441029d62d802af92b1bdc5))
* **platform:** turn on platform-argocd-delivery in local after its live run ([#1307](https://github.com/corekraft/kore/issues/1307)) ([efe5866](https://github.com/corekraft/kore/commit/efe58666658d3c2f8dcda3bfa376168afac05fbc))
* **platform:** turn on platform-organization-service-apis in local after its live run ([#1284](https://github.com/corekraft/kore/issues/1284)) ([7bb59f9](https://github.com/corekraft/kore/commit/7bb59f924d7682d40aea1e944d9b97c1ea19ca19)), closes [#1108](https://github.com/corekraft/kore/issues/1108)
* **platform:** turn on shell-aware-zsh-rules and orchestrator-tick in local ([#987](https://github.com/corekraft/kore/issues/987)) ([0b7aa3d](https://github.com/corekraft/kore/commit/0b7aa3d293da63b31e97df22784ad6df32f07217))
* **platform:** turn on signed-main-sends in local ([#1100](https://github.com/corekraft/kore/issues/1100)) ([ee20db6](https://github.com/corekraft/kore/commit/ee20db656b8f98a9b5117168fb15dfc7d684af69))
* **testing:** add a golden-path route set and a scale-out-and-back check to the load harness ([#1297](https://github.com/corekraft/kore/issues/1297)) ([965f9f6](https://github.com/corekraft/kore/commit/965f9f614121ded400c7674f5b63b51ddd9fe614))
* **tooling:** add the agentgateway listener probe for passthrough, HTTPS and listener sets ([#1273](https://github.com/corekraft/kore/issues/1273)) ([23db686](https://github.com/corekraft/kore/commit/23db68634378cfcf1789f23a5cf592afe18a303e)), closes [#1218](https://github.com/corekraft/kore/issues/1218)


### Bug fixes

* **harness:** bound the first signals poll to a day so ci.main and owner.action get recorded ([#786](https://github.com/corekraft/kore/issues/786)) ([c8d80f4](https://github.com/corekraft/kore/commit/c8d80f4e6fb66f28bf053f00132945c79f4c5b2a))
* **harness:** name the reads a read-only role may run in its refusal ([#886](https://github.com/corekraft/kore/issues/886)) ([97694dc](https://github.com/corekraft/kore/commit/97694dc2a3160a62191a169a4033b682b816ef68))
* **harness:** read the judge's login through graphql so an app can approve ([#935](https://github.com/corekraft/kore/issues/935)) ([92226b2](https://github.com/corekraft/kore/commit/92226b278bed3bc99c1f9d14c1a27f90f9b7ab86))
* **harness:** take the role-worktree root from the launch worktree's git top level ([#879](https://github.com/corekraft/kore/issues/879)) ([6f55a3a](https://github.com/corekraft/kore/commit/6f55a3a18902743a5e313256d41a072dd65161fb))
* **platform:** disable the k3s metrics-server add-on so the catalog release is its only owner ([#793](https://github.com/corekraft/kore/issues/793)) ([c1bedfd](https://github.com/corekraft/kore/commit/c1bedfd372897f0ec4a69ed6fd7a87fdce356e7a)), closes [#792](https://github.com/corekraft/kore/issues/792)
* **platform:** give Argo CD Applications the environment values each release takes ([#1305](https://github.com/corekraft/kore/issues/1305)) ([2e62f12](https://github.com/corekraft/kore/commit/2e62f124fe8d8691f163e8d41a63879a47ef336e))
* **platform:** give delivered releases' namespaces one owner, Argo CD ([#1296](https://github.com/corekraft/kore/issues/1296)) ([4f691c4](https://github.com/corekraft/kore/commit/4f691c48b43458c385c32e6d0a4f46280b3e9012))
* **platform:** give the golden-path namespace one owner, Argo CD ([#1301](https://github.com/corekraft/kore/issues/1301)) ([244dbfb](https://github.com/corekraft/kore/commit/244dbfb8c662c952d010d52f1fb6a99ffb82c07a))
* **platform:** judge Application health after kore-config-delivery, not at Argo CD bootstrap ([#1293](https://github.com/corekraft/kore/issues/1293)) ([2037c3a](https://github.com/corekraft/kore/commit/2037c3a6acaea4ade59de0cbee1615be9a5549c8))
* **platform:** name a control-plane restart when the API drops during a readiness wait ([#1310](https://github.com/corekraft/kore/issues/1310)) ([f72b61e](https://github.com/corekraft/kore/commit/f72b61e6d997eb9951f36090e4743cd6c6b37c94)), closes [#1309](https://github.com/corekraft/kore/issues/1309)
* **platform:** pass no feature flags to the delivery charts whose closed schemas refuse them ([#1286](https://github.com/corekraft/kore/issues/1286)) ([4257ed9](https://github.com/corekraft/kore/commit/4257ed9f4aac643b537435255c37ce3bd99d43bc))
* **platform:** probe the golden-path Gateway at its published address or name the gap ([#1317](https://github.com/corekraft/kore/issues/1317)) ([cac8563](https://github.com/corekraft/kore/commit/cac85631c27883bd9ad172ec15a2d252ead99710))
* **platform:** render config-delivery Applications as OCI sources for Argo CD ([#1290](https://github.com/corekraft/kore/issues/1290)) ([ce1197a](https://github.com/corekraft/kore/commit/ce1197ad5c2aa6000356d0c31adead2b992331fd)), closes [#1289](https://github.com/corekraft/kore/issues/1289) [#1110](https://github.com/corekraft/kore/issues/1110)
* **platform:** retry the CRD wait while its status is still empty ([#1294](https://github.com/corekraft/kore/issues/1294)) ([3dae04c](https://github.com/corekraft/kore/commit/3dae04cb45b651793b5d00c595aa6ccaf287469b))
* **platform:** wait for a Crossplane Provider's Installed and Healthy conditions, not rollout status ([#790](https://github.com/corekraft/kore/issues/790)) ([b0c9189](https://github.com/corekraft/kore/commit/b0c91891e0c57b1278dd4e7e4870546dcca96605)), closes [#789](https://github.com/corekraft/kore/issues/789)
* **platform:** wait for Argo CD delivered releases before the admission gate ([#1303](https://github.com/corekraft/kore/issues/1303)) ([3e9d229](https://github.com/corekraft/kore/commit/3e9d229abd7ff0446f7f207fc35f867cad1099e5))
* **platform:** wait for the Gatekeeper webhook before applying later bootstrap components ([#788](https://github.com/corekraft/kore/issues/788)) ([5a33a5b](https://github.com/corekraft/kore/commit/5a33a5b3e5a09ec46f321163252aae2ae013a2b2))
* **reference:** pin the reference app base image by digest ([#1269](https://github.com/corekraft/kore/issues/1269)) ([5780b90](https://github.com/corekraft/kore/commit/5780b90fc4b70c6dabe624ad161751ca3bf5a8ff))
* **scan:** ignore the picomatch advisory GHSA-fc5q-39xc-vjpf until 2027-01-16 ([#1057](https://github.com/corekraft/kore/issues/1057)) ([059d524](https://github.com/corekraft/kore/commit/059d524342e6c2055f1dd8e797f6a8842925718e))
* **testing:** model platform-organization-service-apis as on in the local integration specs ([#1288](https://github.com/corekraft/kore/issues/1288)) ([49946b6](https://github.com/corekraft/kore/commit/49946b6ab6f208fa4fa29eaf0b38db08b1a7c99b))


### Refactoring

* **harness:** extract orchestrate run's steps into one function per stage ([#887](https://github.com/corekraft/kore/issues/887)) ([361d665](https://github.com/corekraft/kore/commit/361d6655073742a43d1ee4823aa19e771e256cd5)), closes [#856](https://github.com/corekraft/kore/issues/856)
* **harness:** give each standing writer rule one owner ([#920](https://github.com/corekraft/kore/issues/920)) ([5161116](https://github.com/corekraft/kore/commit/5161116d3d9cc80039d4612ddc43eadd67cb4594)), closes [#870](https://github.com/corekraft/kore/issues/870)
* **harness:** move the retro fixtures into the harness integration tree ([#919](https://github.com/corekraft/kore/issues/919)) ([857d100](https://github.com/corekraft/kore/commit/857d100fc18800eca73d7c95852bcf53176502b7))
* **harness:** remove the superseded perMergedChange field from writer cost ([#1192](https://github.com/corekraft/kore/issues/1192)) ([f047683](https://github.com/corekraft/kore/commit/f047683159d0c02a8cb0016728c5fa195cb8eace)), closes [#1011](https://github.com/corekraft/kore/issues/1011)
* **harness:** retire the unbound role-no-code guard rule ([#782](https://github.com/corekraft/kore/issues/782)) ([2f5c8cc](https://github.com/corekraft/kore/commit/2f5c8ccecba9e2cfc7fd7b67c041c23b742cb77e))
* **platform:** take the fixtures' platform domain from one constant ([#1313](https://github.com/corekraft/kore/issues/1313)) ([bde52e0](https://github.com/corekraft/kore/commit/bde52e0500aeb32aa134d73075d76d5d727dfdb2))


### Documentation

* **adr:** accept ADR 0121, the orchestrator is a tick with judgment panes ([#969](https://github.com/corekraft/kore/issues/969)) ([91fec7e](https://github.com/corekraft/kore/commit/91fec7eef660f58fb4b66f7614aba95efbd07ef2))
* **adr:** link the source idea in adr 0122 ([#934](https://github.com/corekraft/kore/issues/934)) ([900d733](https://github.com/corekraft/kore/commit/900d7333ae5f01868e0667f9205ef33a42d3060b))
* **adr:** record local names resolving through platform dns and one loopback entry point ([#1323](https://github.com/corekraft/kore/issues/1323)) ([8f54cad](https://github.com/corekraft/kore/commit/8f54cad5ee5425fc4dd3120846364c08e83ecf49))
* **adr:** record the writer-cost ADR and the Tier origin note ([#1015](https://github.com/corekraft/kore/issues/1015)) ([3fd82a2](https://github.com/corekraft/kore/commit/3fd82a2f196eaca6191d50b24401ad2549235594)), closes [#1006](https://github.com/corekraft/kore/issues/1006)
* **agents:** reword the safety bullet to name every sender ([#900](https://github.com/corekraft/kore/issues/900)) ([6793da8](https://github.com/corekraft/kore/commit/6793da873f511cbf066a216e04fea504664b68b6)), closes [#838](https://github.com/corekraft/kore/issues/838)
* change agent def ([af335d1](https://github.com/corekraft/kore/commit/af335d167d2d06c0eb8882cea8eddd6c3eb3c440))
* **decisions:** accept ADR 0126 on the owner's word ([#1148](https://github.com/corekraft/kore/issues/1148)) ([1385f06](https://github.com/corekraft/kore/commit/1385f065f0ed05941559d5845cc4ea86a6016f59))
* **decisions:** accept ADRs 0123, 0124 and 0125 on the owner's word ([#1132](https://github.com/corekraft/kore/issues/1132)) ([38da7d6](https://github.com/corekraft/kore/commit/38da7d6c874a64433fb66f3ae02051bfa8fe40c5))
* **decisions:** add adr 0123 and align ideas 0019 to 0021 ([#946](https://github.com/corekraft/kore/issues/946)) ([512eca9](https://github.com/corekraft/kore/commit/512eca9c676758a77acbb766f4ddffef998ce82f))
* **decisions:** refine stale wording in ADRs 0047 and 0070 ([#1274](https://github.com/corekraft/kore/issues/1274)) ([efa39f9](https://github.com/corekraft/kore/commit/efa39f970d548ad503575676161f31f9259f7585)), closes [#1188](https://github.com/corekraft/kore/issues/1188)
* **glossary:** add the review-round terms beside rework ([#1167](https://github.com/corekraft/kore/issues/1167)) ([e9c9b4c](https://github.com/corekraft/kore/commit/e9c9b4ca9ab592760d0f9e2308d0c3df7ceaaa19))
* **glossary:** define the main-session cost terms and add the ADR 0119 guard addendum ([#1059](https://github.com/corekraft/kore/issues/1059)) ([178159c](https://github.com/corekraft/kore/commit/178159cfb915d036b852f55b611a30d5f0f05e0f)), closes [#1035](https://github.com/corekraft/kore/issues/1035) [#1031](https://github.com/corekraft/kore/issues/1031)
* **glossary:** define window effort, randomized launch and arm ([#1071](https://github.com/corekraft/kore/issues/1071)) ([65af4d3](https://github.com/corekraft/kore/commit/65af4d31c1de79ee8aa4d57c1674d61169ce116a)), closes [#1067](https://github.com/corekraft/kore/issues/1067)
* **harness:** add the decision-advisor live verification idea (0017) ([#917](https://github.com/corekraft/kore/issues/917)) ([4ef88d4](https://github.com/corekraft/kore/commit/4ef88d466bfa74127bafb0803cb40e39b214e1e8)), closes [#916](https://github.com/corekraft/kore/issues/916)
* **harness:** read sessions per idea beside the closed-idea count ([#1262](https://github.com/corekraft/kore/issues/1262)) ([b5c2463](https://github.com/corekraft/kore/commit/b5c2463444489e9b2279026128a9a93787f79d9f))
* **harness:** record the [#849](https://github.com/corekraft/kore/issues/849) cut on idea 0015 and leave the related-tests rule to writer.md ([#993](https://github.com/corekraft/kore/issues/993)) ([8076b87](https://github.com/corekraft/kore/commit/8076b87b124e1ea7eeb065de8ff762b0049f3986)), closes [#803](https://github.com/corekraft/kore/issues/803)
* **harness:** tell the main session to name no model for a writer while the window is open ([#1076](https://github.com/corekraft/kore/issues/1076)) ([761fb18](https://github.com/corekraft/kore/commit/761fb18e95463eadfa7d28bc68b4f5e4efcfe450))
* **harness:** tell the writer to write multi-line files with the Write tool ([#912](https://github.com/corekraft/kore/issues/912)) ([7d5d343](https://github.com/corekraft/kore/commit/7d5d343f97918caa52b44e15ef651cd976a82039)), closes [#911](https://github.com/corekraft/kore/issues/911)
* **ideas:** add idea 0018 for owner-authored writer prs ([#931](https://github.com/corekraft/kore/issues/931)) ([4d0b108](https://github.com/corekraft/kore/commit/4d0b1087097a88f602d0a618fe4641464f69429b))
* **ideas:** add window effort, exclusion rule, spend and gates to the writer-tier idea ([#1184](https://github.com/corekraft/kore/issues/1184)) ([203d9d7](https://github.com/corekraft/kore/commit/203d9d73ad4f0f33cf73b788b11c8f4f11eab30a)), closes [#1070](https://github.com/corekraft/kore/issues/1070)
* **ideas:** amend idea 0022 to the guard-block metric and park it ([#992](https://github.com/corekraft/kore/issues/992)) ([cf45a41](https://github.com/corekraft/kore/commit/cf45a413167993784689765acfd491cb6f13a1e9)), closes [#976](https://github.com/corekraft/kore/issues/976)
* **ideas:** amend idea 0023 to the retro-scan metric and add follow-up ([#995](https://github.com/corekraft/kore/issues/995)) ([f200488](https://github.com/corekraft/kore/commit/f20048878538fbe810070058d07ae26870f79493)), closes [#979](https://github.com/corekraft/kore/issues/979)
* **ideas:** count Kore-published host ports bound off loopback ([#1322](https://github.com/corekraft/kore/issues/1322)) ([c217d80](https://github.com/corekraft/kore/commit/c217d8017a280f3dffa71ee5f247e51777dec82c))
* **ideas:** file idea 0026 for the mechanical review checks ([#1056](https://github.com/corekraft/kore/issues/1056)) ([a41f40e](https://github.com/corekraft/kore/commit/a41f40ed42ca4fc065182823bf8e3840f1014044)), closes [#1043](https://github.com/corekraft/kore/issues/1043)
* **ideas:** file ten harness ideas from the loop autonomy analysis and retro ([#800](https://github.com/corekraft/kore/issues/800)) ([3fe0e50](https://github.com/corekraft/kore/commit/3fe0e50e8f11ec5147da3b63e6149b5866385188))
* **ideas:** file the E3 idea for a main session that does not poll ([#1121](https://github.com/corekraft/kore/issues/1121)) ([941e4f6](https://github.com/corekraft/kore/commit/941e4f6df10f61856cd33d5f2021071b4a2bcc15)), closes [#1049](https://github.com/corekraft/kore/issues/1049)
* **ideas:** file the idea for the randomized writer-tier window ([#1170](https://github.com/corekraft/kore/issues/1170)) ([b3cdf9a](https://github.com/corekraft/kore/commit/b3cdf9a80f1d406c2c0035fc28a6b6a1367d18be))
* **ideas:** file the seven ideas from the 2026-11-18 retro ([#1102](https://github.com/corekraft/kore/issues/1102)) ([010a9e1](https://github.com/corekraft/kore/commit/010a9e17c73e1369edd9539b2919163094d4902d))
* **ideas:** file two harness ideas from the 2026-11-17 retro ([#966](https://github.com/corekraft/kore/issues/966)) ([13e92bb](https://github.com/corekraft/kore/commit/13e92bbd1ae316749c26c4760c76409d782cd8bd))
* **ideas:** record idea 0016 as no-behaviour-change, run in the loop ([#804](https://github.com/corekraft/kore/issues/804)) ([#991](https://github.com/corekraft/kore/issues/991)) ([e8bf724](https://github.com/corekraft/kore/commit/e8bf7241b83448af5616a5805b8bd545cfddebf9))
* **ideas:** record the [#977](https://github.com/corekraft/kore/issues/977) cut of idea 0023 and the go for [#980](https://github.com/corekraft/kore/issues/980) ([#989](https://github.com/corekraft/kore/issues/989)) ([494cf4b](https://github.com/corekraft/kore/commit/494cf4b85ef9e863bedf9ca6749be14fca30a19e))
* **ideas:** record the [#977](https://github.com/corekraft/kore/issues/977) cut of idea 0023 as blocked, with a no-go ([#983](https://github.com/corekraft/kore/issues/983)) ([f201418](https://github.com/corekraft/kore/commit/f2014186521399568b09feaa36700fff98c68b81))
* **ideas:** record the merge dates of the three mechanical review checks ([#1081](https://github.com/corekraft/kore/issues/1081)) ([936b9e1](https://github.com/corekraft/kore/commit/936b9e1bebf92d78c7b6a64618a7d4fcb96b9d89))
* **ideas:** record the precheck failure baseline for idea 0010 ([#901](https://github.com/corekraft/kore/issues/901)) ([469e435](https://github.com/corekraft/kore/commit/469e4356e621e355f8b04336bc127aac0c073b87))
* **ideas:** word the window spend volume as an input, not a share value ([#1185](https://github.com/corekraft/kore/issues/1185)) ([3514c75](https://github.com/corekraft/kore/commit/3514c756602d213152d351a7d41067a0bc2ca452))
* **plan:** correct stale plan 15 and vision text before the live proofs ([#1270](https://github.com/corekraft/kore/issues/1270)) ([87980c8](https://github.com/corekraft/kore/commit/87980c8528212b7cbc8bdd9ed734d068413dc02a)), closes [#1106](https://github.com/corekraft/kore/issues/1106)
* **plan:** warn that send-back categories shift plan 12 counts ([#967](https://github.com/corekraft/kore/issues/967)) ([59a1de0](https://github.com/corekraft/kore/commit/59a1de0e9813186e997f3ce21134370805beb049))
* record the now footprint baseline ([#784](https://github.com/corekraft/kore/issues/784)) ([1db2a22](https://github.com/corekraft/kore/commit/1db2a221f6409188f0ad7cd398ce9b1c23a1f7c6))
* use the reserved example.com domain in domain examples ([#1228](https://github.com/corekraft/kore/issues/1228)) ([45c17c2](https://github.com/corekraft/kore/commit/45c17c275b3d6c536bd699ef38776ed1134382be))

## [0.8.0](https://github.com/corekraft/kore/compare/v0.7.0...v0.8.0) (2026-11-16)


### Features

* **harness:** add session send with the shared follow-up prefix ([#771](https://github.com/corekraft/kore/issues/771)) ([b9cb3f2](https://github.com/corekraft/kore/commit/b9cb3f232577bf408b5f446ce747f220d18adf91))
* **harness:** file the automatic retro's proposals as ideas behind automatic-retro ([#780](https://github.com/corekraft/kore/issues/780)) ([deca05f](https://github.com/corekraft/kore/commit/deca05fad7a557811feaad6192ec0b6213a1e27c))
* **harness:** name the writer's skills in its brief from the paths it names ([#778](https://github.com/corekraft/kore/issues/778)) ([aba1d4e](https://github.com/corekraft/kore/commit/aba1d4e1059daa93aba7bf4ae92ed5d363443da9))
* **harness:** open pull requests through pr open ([#764](https://github.com/corekraft/kore/issues/764)) ([203826c](https://github.com/corekraft/kore/commit/203826c0f715f567c9c247607b93f0f9745f173a)), closes [#746](https://github.com/corekraft/kore/issues/746)
* **harness:** record where each session launch's tier came from ([#770](https://github.com/corekraft/kore/issues/770)) ([2ff97ee](https://github.com/corekraft/kore/commit/2ff97ee12b70fb94c409a39e4e1bdc6a2e0aaf01))
* **harness:** report unused agents and print ready proposals in the retro scan ([#772](https://github.com/corekraft/kore/issues/772)) ([1011658](https://github.com/corekraft/kore/commit/1011658c91eee7723a2d4e4334ec80d53de0f10a))
* **harness:** retire spawn-session for herdr's own skill and add session check ([#779](https://github.com/corekraft/kore/issues/779)) ([5578df2](https://github.com/corekraft/kore/commit/5578df2d37911b6ebdfadc503d195c690815646e))
* **harness:** review run spawns the Reviewer and posts its verdict ([#775](https://github.com/corekraft/kore/issues/775)) ([93167fe](https://github.com/corekraft/kore/commit/93167fedc5eacef838c5a29675dadc5ff80a89b4))
* **harness:** session spawn refuses an undefined role and states the naming rules ([#774](https://github.com/corekraft/kore/issues/774)) ([5ce20e7](https://github.com/corekraft/kore/commit/5ce20e779f8ce115d7091ef35afde1feefd0a3f8))


### Refactoring

* **harness:** remove the orchestrator and concierge agents ([#773](https://github.com/corekraft/kore/issues/773)) ([ea6e847](https://github.com/corekraft/kore/commit/ea6e847f4175f60e29af1f4b95334277b5f1019b))
* **harness:** remove the refiner, challenger and challenge machinery ([#776](https://github.com/corekraft/kore/issues/776)) ([13c8970](https://github.com/corekraft/kore/commit/13c8970a48347092983018023d602d139dc3851b))


### Documentation

* **harness:** record the delivery loop's role set in an ADR and the glossary ([#768](https://github.com/corekraft/kore/issues/768)) ([9d6d5a7](https://github.com/corekraft/kore/commit/9d6d5a7bf11f7b46109db44469ad6a3eb4df7bec))

## [0.7.0](https://github.com/corekraft/kore/compare/v0.6.0...v0.7.0) (2026-11-15)


### Features

* **harness:** add a test-related task that runs only the related unit tests ([#762](https://github.com/corekraft/kore/issues/762)) ([04ef476](https://github.com/corekraft/kore/commit/04ef476e102436d049f18f647701af1694810560))
* **harness:** send a failing precheck back before any judge pane ([#763](https://github.com/corekraft/kore/issues/763)) ([8f9b4b8](https://github.com/corekraft/kore/commit/8f9b4b8abcee8f297c2a35655cd3efe6cdc838bc))


### Bug fixes

* **release:** carry template image names to the lock step and fail on an empty one ([#767](https://github.com/corekraft/kore/issues/767)) ([d4c8565](https://github.com/corekraft/kore/commit/d4c8565c9ec0dea3e22f7bad471ecf8daeb61922))

## [0.6.0](https://github.com/corekraft/kore/compare/v0.5.0...v0.6.0) (2026-11-15)


### Features

* **platform:** turn on the four agentgateway flags in local ([#734](https://github.com/corekraft/kore/issues/734)) ([774ca3a](https://github.com/corekraft/kore/commit/774ca3ab6832e18ab30c170d38588b5550c2253a))


### Bug fixes

* **release:** name each packaged chart after its catalog entry ([#736](https://github.com/corekraft/kore/issues/736)) ([6370981](https://github.com/corekraft/kore/commit/6370981cab62ce4fe4e001c7f948e59f42b7de03))
* **templates:** train and run the BFF AOT cache from a jar class path ([#738](https://github.com/corekraft/kore/issues/738)) ([7ad85bf](https://github.com/corekraft/kore/commit/7ad85bfefaaa437b65454df23e6f1a26c631d351))


### Documentation

* **harness:** key the reviewer live-run rule on the declared safety pattern ([#761](https://github.com/corekraft/kore/issues/761)) ([0158a18](https://github.com/corekraft/kore/commit/0158a1864f95d8301e44fd89deca497396e7c014))
* **harness:** trim the judge definition to its judgement ([#760](https://github.com/corekraft/kore/issues/760)) ([08dcf3e](https://github.com/corekraft/kore/commit/08dcf3edf7c114bd7d907beb8b3a7c48d59bfc53))
* **plan:** record the confirmed agentgateway ingress outcome ([#733](https://github.com/corekraft/kore/issues/733)) ([cb91755](https://github.com/corekraft/kore/commit/cb91755d35faa7e08fe552032b53e96ac4cbdcfc))
* **skills:** carry only judgement and align testing guidance with ADR 0098 ([#759](https://github.com/corekraft/kore/issues/759)) ([c18aa34](https://github.com/corekraft/kore/commit/c18aa340b5b0c9056f42631e6db364ccbcfb15a5))

## [0.5.0](https://github.com/corekraft/kore/compare/v0.4.0...v0.5.0) (2026-11-15)


### Features

* **admission:** prove denial of untrusted images and report registry or verifier outage as degraded ([#66](https://github.com/corekraft/kore/issues/66)) ([c6782dc](https://github.com/corekraft/kore/commit/c6782dcfccce2156654e11fb720f1f0607a459e7))
* **agents:** add concierge and reader agent definitions with role guards and boundary evals ([#290](https://github.com/corekraft/kore/issues/290)) ([55c7066](https://github.com/corekraft/kore/commit/55c70669756e7c2d24b66ce95c1eb188b77ba3a0))
* **agents:** add orchestrator, writer and judge definitions with enforced role guards ([#288](https://github.com/corekraft/kore/issues/288)) ([05ef5a4](https://github.com/corekraft/kore/commit/05ef5a4af49a4bf2808fb43dab73793220e1b257))
* **agents:** add refiner and challenger with a two-round challenge limit ([#300](https://github.com/corekraft/kore/issues/300)) ([81fc22a](https://github.com/corekraft/kore/commit/81fc22acba413e920324fc9974835e0a23879b44))
* **agents:** concierge answers loop health from the flow report ([#711](https://github.com/corekraft/kore/issues/711)) ([6c03208](https://github.com/corekraft/kore/commit/6c032086378ed97da644a7d084f6918b51e4f3cc))
* **app:** deploy release-signed images only, clean up interrupted releases, report deployed image ([#88](https://github.com/corekraft/kore/issues/88)) ([53b685e](https://github.com/corekraft/kore/commit/53b685e9a289a5c4effb8d57a4678e1b58ce5335))
* **app:** wait for httproute readiness before app up reports success ([#106](https://github.com/corekraft/kore/issues/106)) ([fdf2581](https://github.com/corekraft/kore/commit/fdf25811db5dc5d731c7cc1bc0568649283d3c18))
* **catalog:** add a release owner so Helm skips argocd releases ([#681](https://github.com/corekraft/kore/issues/681)) ([0f0f385](https://github.com/corekraft/kore/commit/0f0f3856ef83e3c5e9262b7ee7ccc00db270e0dc))
* **catalog:** add group sign-in and an Organization and Service catalog to Backstage ([#698](https://github.com/corekraft/kore/issues/698)) ([4ad7e18](https://github.com/corekraft/kore/commit/4ad7e18e1fb977683e2620c4d09a80edc7e2a419))
* **catalog:** add metrics-server behind the autoscaling-defaults flag ([#665](https://github.com/corekraft/kore/issues/665)) ([7a6c8b7](https://github.com/corekraft/kore/commit/7a6c8b7a869f04b7d598f9c7b6c880d890063c4d))
* **catalog:** add the golden-path ApplicationSet behind the platform-argocd-delivery flag ([#679](https://github.com/corekraft/kore/issues/679)) ([50665de](https://github.com/corekraft/kore/commit/50665defadcec869983c0b89b0acd6f36eeb3c05))
* **catalog:** add the platform Argo CD behind the platform-argocd-delivery flag ([#677](https://github.com/corekraft/kore/issues/677)) ([4ed3019](https://github.com/corekraft/kore/commit/4ed301985289fdd33a9b5d6b7317ff4a696efa51))
* **catalog:** hand configuration releases to Argo CD by chart digest behind the flag ([#685](https://github.com/corekraft/kore/issues/685)) ([b3db65a](https://github.com/corekraft/kore/commit/b3db65a748422512041998decc6aebf5406e1b31))
* **catalog:** install the Keycloak operator by digest behind the platform-portal flag ([#690](https://github.com/corekraft/kore/issues/690)) ([0ec31a2](https://github.com/corekraft/kore/commit/0ec31a2ae992ede4108e93ffc8241c5166d0a77f))
* **catalog:** install the Keycloak provider and own the realm in the Organization ([#693](https://github.com/corekraft/kore/issues/693)) ([b4e8cc6](https://github.com/corekraft/kore/commit/b4e8cc6ee9ac197f429f9bfd5e228892dd25205d))
* **catalog:** install the platform Backstage behind a Keycloak sign-in proxy under platform-portal ([#694](https://github.com/corekraft/kore/issues/694)) ([2756409](https://github.com/corekraft/kore/commit/2756409fb44326741096214a359756e587346c2b))
* **catalog:** install the platform Keycloak with a retained database behind platform-portal ([#691](https://github.com/corekraft/kore/issues/691)) ([6760bb6](https://github.com/corekraft/kore/commit/6760bb6d99a1650c4fa64c331f148cd21e69fcf1))
* **catalog:** provision default service dashboards and notify-only alerts behind platform-portal ([#692](https://github.com/corekraft/kore/issues/692)) ([3a67f26](https://github.com/corekraft/kore/commit/3a67f26bb6ee55b6e781916111fa09788758aa36))
* **catalog:** reach HTTPS on each service's default host behind the platform-argocd-delivery flag ([#682](https://github.com/corekraft/kore/issues/682)) ([dba444d](https://github.com/corekraft/kore/commit/dba444d8e5b62bbb9d04792d83e179dc647e5a46))
* **ci:** add a nightly clean local up and a runner timeout ([#346](https://github.com/corekraft/kore/issues/346)) ([00fcef5](https://github.com/corekraft/kore/commit/00fcef5c9e17229dd99774f404954407a29baf7d))
* **ci:** guard release signer permissions and document the manual settings ([#81](https://github.com/corekraft/kore/issues/81)) ([41620db](https://github.com/corekraft/kore/commit/41620db5e543bfa3009c07b302b06660796288ff))
* **ci:** render the postgresql composition offline and validate tofu stacks ([#102](https://github.com/corekraft/kore/issues/102)) ([77f62c0](https://github.com/corekraft/kore/commit/77f62c04b67ee7d61f42d7df10a7750310d72177))
* **ci:** run the sast scan on staged source in pre-commit ([#349](https://github.com/corekraft/kore/issues/349)) ([7487fc8](https://github.com/corekraft/kore/commit/7487fc89b358a8eec7e3ede62db59c55a8656eaf))
* **cli:** validate and report platform claims behind the organization-service-apis flag ([#673](https://github.com/corekraft/kore/issues/673)) ([c8ff863](https://github.com/corekraft/kore/commit/c8ff86383ffb880f093149d112b03e7504baa3ff))
* **cluster:** bring up and report a k3d cluster ([#243](https://github.com/corekraft/kore/issues/243)) ([8aed9e0](https://github.com/corekraft/kore/commit/8aed9e01866aba0be614c93d6b1b6c6609fc2517))
* **cluster:** discover retained volumes by storage class and add storage live spec ([#86](https://github.com/corekraft/kore/issues/86)) ([c434e9e](https://github.com/corekraft/kore/commit/c434e9e6ea1d88b1d8715d2234ebdaaee9e9aaea))
* **cluster:** stop and destroy a k3d cluster behind the consent and data gates ([#253](https://github.com/corekraft/kore/issues/253)) ([cb36ed3](https://github.com/corekraft/kore/commit/cb36ed346dc7a710cd26822d57c9715d1d54c9af))
* **cluster:** trust the registry CA on k3d through a mounted directory ([#256](https://github.com/corekraft/kore/issues/256)) ([a14ecce](https://github.com/corekraft/kore/commit/a14eccecb55f26403eb52d959a3fa341c9f30b8e))
* **config:** accept the k3d provider beside minikube ([#232](https://github.com/corekraft/kore/issues/232)) ([044ddf0](https://github.com/corekraft/kore/commit/044ddf00b6165a990c7d72883a31bfe1bea4ea45))
* **config:** add a warnings channel to kore validate and an exemptionCheck mode ([#642](https://github.com/corekraft/kore/issues/642)) ([ca6630f](https://github.com/corekraft/kore/commit/ca6630fd362862f6850c3f757408887fa14825d7))
* **config:** add feature flags to environment overlays ([#229](https://github.com/corekraft/kore/issues/229)) ([a0acee8](https://github.com/corekraft/kore/commit/a0acee8d7bfb1c2b1e489f43b64eef197a763189))
* **config:** count provider-owned crd groups as owned in crd-ownership ([#305](https://github.com/corekraft/kore/issues/305)) ([663c5e8](https://github.com/corekraft/kore/commit/663c5e8bff5657458094145e9baeea9d3bec777a))
* **config:** cover static-pass namespaces and the admission gate writer in the exemption check ([#655](https://github.com/corekraft/kore/issues/655)) ([236ed82](https://github.com/corekraft/kore/commit/236ed8226f15c9bdec078ae9f2e2021b8971d6f4)), closes [#625](https://github.com/corekraft/kore/issues/625) [#613](https://github.com/corekraft/kore/issues/613)
* **config:** declare the platform-portal flag and pin Keycloak behind it ([#688](https://github.com/corekraft/kore/issues/688)) ([f05019b](https://github.com/corekraft/kore/commit/f05019bdac536615bb6ca732001bcd4f395ed2e0))
* **config:** drop minikube as a provider from cluster, config, local and diagnostics ([#311](https://github.com/corekraft/kore/issues/311)) ([5f9418d](https://github.com/corekraft/kore/commit/5f9418ddbc8da3e95ed7362f0a440eff7593ea66))
* **config:** gate catalog components by a feature flag ([#240](https://github.com/corekraft/kore/issues/240)) ([44f9ed4](https://github.com/corekraft/kore/commit/44f9ed47e21c5bf64b9c4d41fe981072949ac513))
* **config:** list gatekeeper exemptions with their adr and check them in kore validate ([#646](https://github.com/corekraft/kore/issues/646)) ([0156489](https://github.com/corekraft/kore/commit/0156489451e439de616675544218d11de9bdc8cf))
* **diagnostics:** flag k3d, k3s and local-path names in application manifests ([#315](https://github.com/corekraft/kore/issues/315)) ([28b5550](https://github.com/corekraft/kore/commit/28b55509b0ae98d57a1fd4c824ff492ae7156f39))
* gate application admission on platform readiness ([#68](https://github.com/corekraft/kore/issues/68)) ([3dde0ff](https://github.com/corekraft/kore/commit/3dde0ff77df4a90e7f5a306453b9a355ce44e4fa))
* **guard:** block k3d cluster delete alongside minikube delete ([#228](https://github.com/corekraft/kore/issues/228)) ([c5b54a5](https://github.com/corekraft/kore/commit/c5b54a5138a6e210e608fd8506e7fbf7231fcad5))
* **harness:** activate a guardrail only on a person's recorded approval ([#721](https://github.com/corekraft/kore/issues/721)) ([16f10bf](https://github.com/corekraft/kore/commit/16f10bf10385280c2c0655acedd820adc706628e))
* **harness:** add adr new to create a valid ADR and index entry ([#237](https://github.com/corekraft/kore/issues/237)) ([f94a081](https://github.com/corekraft/kore/commit/f94a0813ff889600872e68c61c28921902c51267))
* **harness:** add adr supersede and shrink the write-adr skill ([#247](https://github.com/corekraft/kore/issues/247)) ([aed916b](https://github.com/corekraft/kore/commit/aed916bc194cfc677f68893d4378ae6424b28d2b))
* **harness:** add evaluate to record a harness idea's outcome from the ledger metric ([#719](https://github.com/corekraft/kore/issues/719)) ([060e943](https://github.com/corekraft/kore/commit/060e9431fb657013c25f060d2cd4dc462601a789))
* **harness:** add flow report mapping events to stages and naming the bottleneck ([#252](https://github.com/corekraft/kore/issues/252)) ([7c044ad](https://github.com/corekraft/kore/commit/7c044adbe55ad0f9c767f350673789cca5a3c327))
* **harness:** add harness approve behind the automatic-approval flag ([#718](https://github.com/corekraft/kore/issues/718)) ([239fb24](https://github.com/corekraft/kore/commit/239fb245653410cb067bb613c6c61e1356cfd2da))
* **harness:** add idea records with create, list, show, and kb-check validation ([#241](https://github.com/corekraft/kore/issues/241)) ([8a8eb09](https://github.com/corekraft/kore/commit/8a8eb090ef1b2d26d98d768a3dbfd660ce20adb2))
* **harness:** add judge approve so the judge can satisfy the required approval ([#604](https://github.com/corekraft/kore/issues/604)) ([6cc4b05](https://github.com/corekraft/kore/commit/6cc4b0590eced31c9d9fb70d124ce38fd9b9bb6b))
* **harness:** add judge diff and allow joined sed print ranges for the judge ([#638](https://github.com/corekraft/kore/issues/638)) ([d05f4c7](https://github.com/corekraft/kore/commit/d05f4c7a6e1101008b1e563e9ddf0f891834ef90))
* **harness:** add judge precheck with safety-pattern declaration ([#304](https://github.com/corekraft/kore/issues/304)) ([6eaa611](https://github.com/corekraft/kore/commit/6eaa611857009e06cc12ce3bf07379533040a9ae))
* **harness:** add plan active with a shared plan parser ([#233](https://github.com/corekraft/kore/issues/233)) ([f78b6b6](https://github.com/corekraft/kore/commit/f78b6b6b01ef927d895994b07666b95f7e06c7a8))
* **harness:** add plan next and clear-next and shrink the handoff skill ([#258](https://github.com/corekraft/kore/issues/258)) ([5d765c4](https://github.com/corekraft/kore/commit/5d765c4643118d8eb6a3038b7f4aa6b87125872a))
* **harness:** add plan tick to tick an item and update its lists and counts ([#244](https://github.com/corekraft/kore/issues/244)) ([8048bfe](https://github.com/corekraft/kore/commit/8048bfe57c88b5c8dfdb3643f9503f1d7d4dd9b8))
* **harness:** add retro due and retro record to decide when a retro runs ([#712](https://github.com/corekraft/kore/issues/712)) ([c056c2e](https://github.com/corekraft/kore/commit/c056c2e3c7eb1e2b0c9312ff338d5473129a8f99))
* **harness:** add session spawn --worktree and shrink the spawn-session skill ([#267](https://github.com/corekraft/kore/issues/267)) ([dcf3dfd](https://github.com/corekraft/kore/commit/dcf3dfd5d78f7b66bc6f4a15b4125beb9d1c6fe2))
* **harness:** add session spawn to place and name a herdr pane ([#235](https://github.com/corekraft/kore/issues/235)) ([c129559](https://github.com/corekraft/kore/commit/c129559b436e682a556b58ea1cb10e523368dcf4))
* **harness:** add session wait and close with busy retry and model check ([#251](https://github.com/corekraft/kore/issues/251)) ([9243402](https://github.com/corekraft/kore/commit/9243402c665396264833870ab67bde87a6520e58))
* **harness:** add skill audit reporting description and body budgets ([#234](https://github.com/corekraft/kore/issues/234)) ([97e6a7d](https://github.com/corekraft/kore/commit/97e6a7d0dcbe890e6fd63d6e21fd2acaa38ad798))
* **harness:** add status tool for the concierge ([#298](https://github.com/corekraft/kore/issues/298)) ([9b7f386](https://github.com/corekraft/kore/commit/9b7f386949e63406a62e28fd2f589197e7000893))
* **harness:** add the delivery queue and writer escalation counting ([#707](https://github.com/corekraft/kore/issues/707)) ([0e00aa1](https://github.com/corekraft/kore/commit/0e00aa1700c82c4de27f93aa358132613ab3a544))
* **harness:** add the ledger domain with validated record and list ([#236](https://github.com/corekraft/kore/issues/236)) ([0dfdeb6](https://github.com/corekraft/kore/commit/0dfdeb62fef091faf95ab92aee8c9668361f48f2))
* **harness:** attribute events to ideas and add outcome metrics agents cannot set ([#354](https://github.com/corekraft/kore/issues/354)) ([df3e96d](https://github.com/corekraft/kore/commit/df3e96db473ba7365d0db717bee9f3eb79cae4fb))
* **harness:** block a bare herdr agent start and name session spawn ([#455](https://github.com/corekraft/kore/issues/455)) ([f788b2c](https://github.com/corekraft/kore/commit/f788b2c058ff44d37c6b98afd08974e28f5d2595))
* **harness:** declare guard rule modes in a guardrail inventory ([#289](https://github.com/corekraft/kore/issues/289)) ([525b823](https://github.com/corekraft/kore/commit/525b82391f9999961431fe54f615edec283fee43))
* **harness:** detect duplicate challenge rounds and count only the gh user's ([#308](https://github.com/corekraft/kore/issues/308)) ([9298818](https://github.com/corekraft/kore/commit/92988186ecf705e856590a54823a07d521025e8f))
* **harness:** dispatch hooks through the harness, porting skill-links ([#264](https://github.com/corekraft/kore/issues/264)) ([8c76b69](https://github.com/corekraft/kore/commit/8c76b69c5120a93f49b424af580883e3dc6b5ceb))
* **harness:** enforce the guardrail-demotion guard ([#594](https://github.com/corekraft/kore/issues/594)) ([79a6b8d](https://github.com/corekraft/kore/commit/79a6b8d8473b2ba1cf321e95edae6852932fdf34))
* **harness:** fail kb-check strict on a skill over budget ([#294](https://github.com/corekraft/kore/issues/294)) ([297846c](https://github.com/corekraft/kore/commit/297846ce4150021136f6701f1ed4a3db0e8bcc71))
* **harness:** fail the unit run on the test budget with per-domain unconverted lists ([#437](https://github.com/corekraft/kore/issues/437)) ([61baef6](https://github.com/corekraft/kore/commit/61baef614446efd9bc401d300f202d5731b3f404))
* **harness:** file retro findings as harness ideas with a measurable hypothesis ([#716](https://github.com/corekraft/kore/issues/716)) ([a26d1c3](https://github.com/corekraft/kore/commit/a26d1c32dc853cf58650bd173856254bd29af08d))
* **harness:** finish sessions with session notify and retry agent start ([#450](https://github.com/corekraft/kore/issues/450)) ([9abbcc7](https://github.com/corekraft/kore/commit/9abbcc7f3b2dbd1ded444eb92ed1bcdba4a5b954))
* **harness:** give deny rules an audit mode in the guardrail inventory ([#299](https://github.com/corekraft/kore/issues/299)) ([02c8dff](https://github.com/corekraft/kore/commit/02c8dff92c5b9369f5e09f1e729ab41c0aa72c57))
* **harness:** give every session brief a review follow-up section ([#490](https://github.com/corekraft/kore/issues/490)) ([c5a2d53](https://github.com/corekraft/kore/commit/c5a2d531bf97f54f50ea968b8ff408581333cb05))
* **harness:** give judge checklist items an audit mode read from the inventory ([#713](https://github.com/corekraft/kore/issues/713)) ([3172003](https://github.com/corekraft/kore/commit/3172003a07a9a0a1ec425e82303a4a7c8215300d))
* **harness:** guard the judge merge tool as the only role merge path ([#319](https://github.com/corekraft/kore/issues/319)) ([51f1202](https://github.com/corekraft/kore/commit/51f12023942e62b2b1ab2370561c75f6fa55f5ef))
* **harness:** guard the ledger as append-only ([#259](https://github.com/corekraft/kore/issues/259)) ([4d312d5](https://github.com/corekraft/kore/commit/4d312d58d73f9ecad7d91805bffbfc4e1a8a1203))
* **harness:** hand writer and judge panes their own github tokens through a fifo ([#364](https://github.com/corekraft/kore/issues/364)) ([9259b29](https://github.com/corekraft/kore/commit/9259b293bfa32c5d3d4b424d4da4c249d46d7d58))
* **harness:** judge precheck detects a stale bundle; audit the pr safety pattern line ([#636](https://github.com/corekraft/kore/issues/636)) ([13bad6c](https://github.com/corekraft/kore/commit/13bad6c9015d3ec68cbd175d3aee759be9d31bb5))
* **harness:** launch an Opus retro pane between pieces of work behind the automatic-retro flag ([#715](https://github.com/corekraft/kore/issues/715)) ([ebd2147](https://github.com/corekraft/kore/commit/ebd21470d41662ca738279b799a4cfa1dff98c25))
* **harness:** let a tag-gated charts job hold the signing scopes ([#684](https://github.com/corekraft/kore/issues/684)) ([31f1342](https://github.com/corekraft/kore/commit/31f13424b789cd75b457789433b2c0c0f61056a5))
* **harness:** let writers edit hook test files under the guard ([#444](https://github.com/corekraft/kore/issues/444)) ([30ebc3e](https://github.com/corekraft/kore/commit/30ebc3e1a07d07739c24fd69bdbf18ee9f633d8a))
* **harness:** limit the flow report to a time range or named ideas ([#271](https://github.com/corekraft/kore/issues/271)) ([da9917c](https://github.com/corekraft/kore/commit/da9917cec538c8f27f9b988b22232b02e6b41e74))
* **harness:** list the live workflow as developer tooling ([#658](https://github.com/corekraft/kore/issues/658)) ([f73e450](https://github.com/corekraft/kore/commit/f73e4508b814ec1de2b5e2119d0ca6b281b4210c))
* **harness:** measure model-tier changes on cost and send-backs together ([#722](https://github.com/corekraft/kore/issues/722)) ([20a8339](https://github.com/corekraft/kore/commit/20a8339662b27e29125b45da5a29c98ff88730ce))
* **harness:** open one issue per failing nightly integration run ([#464](https://github.com/corekraft/kore/issues/464)) ([c6257e7](https://github.com/corekraft/kore/commit/c6257e7283f9c43d7d63ea3205bf06e13a16d2ab))
* **harness:** poll github into the ledger in the background at session start ([#634](https://github.com/corekraft/kore/issues/634)) ([f79d2d8](https://github.com/corekraft/kore/commit/f79d2d8b3b68da1ea034677a59ce807ded985e5a))
* **harness:** port the context hook to the harness ([#295](https://github.com/corekraft/kore/issues/295)) ([b418d7b](https://github.com/corekraft/kore/commit/b418d7b4d8daae8948d55d609e8c980c34ab4e01))
* **harness:** port the delta hook to the harness ([#275](https://github.com/corekraft/kore/issues/275)) ([ded1878](https://github.com/corekraft/kore/commit/ded1878e51195b8c3304b2f1ffbb8ba5b69efb88))
* **harness:** port the feedback hook to the harness ([#274](https://github.com/corekraft/kore/issues/274)) ([839bb0a](https://github.com/corekraft/kore/commit/839bb0acb476a454d229986df5938e1d0beba462))
* **harness:** port the guard hook to the harness ([#285](https://github.com/corekraft/kore/issues/285)) ([9567e8b](https://github.com/corekraft/kore/commit/9567e8b8d6e51e9470ffd6a125acd983dc4a0045))
* **harness:** port the kb-check hook to the harness ([#287](https://github.com/corekraft/kore/issues/287)) ([1fc9c58](https://github.com/corekraft/kore/commit/1fc9c582c2f306dad481c8dd1a02c327dbc34c43))
* **harness:** port the retro-scan hook to the harness ([#276](https://github.com/corekraft/kore/issues/276)) ([f6bf12a](https://github.com/corekraft/kore/commit/f6bf12a56d4d4d8ed5869a34804fe6258d4ca754))
* **harness:** port the status line and session recorder to the harness ([#297](https://github.com/corekraft/kore/issues/297)) ([8785c9c](https://github.com/corekraft/kore/commit/8785c9cb306fbecd3148c79d89627b52ecb4860e))
* **harness:** port the workflow-permissions hook to the harness ([#273](https://github.com/corekraft/kore/issues/273)) ([854cef4](https://github.com/corekraft/kore/commit/854cef4f1d6b9bfa6fc632d4ca57c0c19a154f69))
* **harness:** post the principles-review verdict in the precheck's format ([#519](https://github.com/corekraft/kore/issues/519)) ([1128bbc](https://github.com/corekraft/kore/commit/1128bbc563e24c73ca2f299cff69f53b7bb2aa49))
* **harness:** prepare a revert for a refuted harness change behind the automatic-revert flag ([#720](https://github.com/corekraft/kore/issues/720)) ([ad02a5d](https://github.com/corekraft/kore/commit/ad02a5d35af5b7848d18cfbbce007250c1152bc8))
* **harness:** read judge reviewers from configuration, owner login by default ([#532](https://github.com/corekraft/kore/issues/532)) ([2b63663](https://github.com/corekraft/kore/commit/2b63663413dd8f51b4653dde2fa27d36c4e049ce))
* **harness:** rebuild the committed bundle with a git merge driver ([#286](https://github.com/corekraft/kore/issues/286)) ([1d955be](https://github.com/corekraft/kore/commit/1d955bed94997c80d74c4deb027ed1ed9ecf8ddb))
* **harness:** recognise every spawned brief by its session-name line ([#509](https://github.com/corekraft/kore/issues/509)) ([608f88c](https://github.com/corekraft/kore/commit/608f88cc5108e47e3856218e4f602d74ee356606))
* **harness:** record a host sample in the ledger at each session spawn ([#644](https://github.com/corekraft/kore/issues/644)) ([5eeeb5a](https://github.com/corekraft/kore/commit/5eeeb5a95a0e0eb815b79e13d54513389777b0e4))
* **harness:** record github issue and pr events with ledger poll-github ([#262](https://github.com/corekraft/kore/issues/262)) ([d1cf6ec](https://github.com/corekraft/kore/commit/d1cf6ec50da8054ed878788cbc8400c19a3330a6))
* **harness:** record herdr pane transitions with ledger poll-herdr ([#255](https://github.com/corekraft/kore/issues/255)) ([d112b58](https://github.com/corekraft/kore/commit/d112b58fc1ba2c47ab71930cc935d743fb0eade1))
* **harness:** record idea outcomes, close the issue, and open follow-up ideas ([#265](https://github.com/corekraft/kore/issues/265)) ([92805a0](https://github.com/corekraft/kore/commit/92805a08eee517b056a1ad477ac12699d0221a92))
* **harness:** record issue.closed and attribute PRs to their issue, with the plan 8 baseline ([#278](https://github.com/corekraft/kore/issues/278)) ([281689b](https://github.com/corekraft/kore/commit/281689b649cdcca21923d9f9784953bbe8b76ee9))
* **harness:** refuse a writer above the host load ceiling ([#552](https://github.com/corekraft/kore/issues/552)) ([b0e7537](https://github.com/corekraft/kore/commit/b0e7537561a5fb2fbbbc0220e42cbffde91bcf98))
* **harness:** remove a merged session's worktree on session close ([#516](https://github.com/corekraft/kore/issues/516)) ([35d11a2](https://github.com/corekraft/kore/commit/35d11a231e381937277e8605b7d41b31e77da1be))
* **harness:** report a missing or extra spec per unit and reset mocks by configuration ([#461](https://github.com/corekraft/kore/issues/461)) ([e9b8a68](https://github.com/corekraft/kore/commit/e9b8a68d7ec96041b76e4dffc1e0d377928af0fb)), closes [#420](https://github.com/corekraft/kore/issues/420)
* **harness:** report audit gates a merge went past and pin merge gate modes ([#714](https://github.com/corekraft/kore/issues/714)) ([fb75765](https://github.com/corekraft/kore/commit/fb757651d7a3e571e245b7e59f1534b1315d22f8))
* **harness:** report guard-block locations in retro-scan behind --evidence ([#511](https://github.com/corekraft/kore/issues/511)) ([3c20c68](https://github.com/corekraft/kore/commit/3c20c681d6b3e5ca9d32d42aca0d81f9aaf42721)), closes [#475](https://github.com/corekraft/kore/issues/475)
* **harness:** report overridden audit warnings in retro-scan evidence ([#527](https://github.com/corekraft/kore/issues/527)) ([4e22129](https://github.com/corekraft/kore/commit/4e2212919b9eb7654a883a696f17deba97f958db))
* **harness:** report toil per stage in the flow report ([#263](https://github.com/corekraft/kore/issues/263)) ([372586e](https://github.com/corekraft/kore/commit/372586eed4d07ce80bff8066394cfbdecaad0909))
* **harness:** report vision Decisions whose label disagrees with their ADR status ([#639](https://github.com/corekraft/kore/issues/639)) ([bface5c](https://github.com/corekraft/kore/commit/bface5c68ed715f721d5fb5cdfb088a5b25fb50e))
* **harness:** report vision.html badges and date that drift from vision.md ([#648](https://github.com/corekraft/kore/issues/648)) ([e159676](https://github.com/corekraft/kore/commit/e15967675132af7252e055c2256ff14d8712b4f8)), closes [#611](https://github.com/corekraft/kore/issues/611)
* **harness:** report work in progress and lead time in the flow report ([#270](https://github.com/corekraft/kore/issues/270)) ([a7f29d5](https://github.com/corekraft/kore/commit/a7f29d55614e96a472b292ffad0909f6a8c4c1a6))
* **harness:** request approval to change a guardrail's mode with outcome evidence ([#717](https://github.com/corekraft/kore/issues/717)) ([152209a](https://github.com/corekraft/kore/commit/152209a02a6cedc90601acb75f9dd3b6e0eac627)), closes [#223](https://github.com/corekraft/kore/issues/223)
* **harness:** require recorded live proof before a flag turns on ([#272](https://github.com/corekraft/kore/issues/272)) ([3563b11](https://github.com/corekraft/kore/commit/3563b114617d0f28ae190641f209725d71b3a3cf))
* **harness:** run an approved idea to a recorded outcome through the orchestrator tracer ([#710](https://github.com/corekraft/kore/issues/710)) ([1315c5b](https://github.com/corekraft/kore/commit/1315c5b7012d929af0f6b9fb16338df58923e059))
* **harness:** run harness checks from the commit, post-edit and stop hooks ([#239](https://github.com/corekraft/kore/issues/239)) ([1667895](https://github.com/corekraft/kore/commit/16678959b125d48d551acc0266f07c0d5352ee5a))
* **harness:** run the judge and orchestrator under a read allowlist ([#318](https://github.com/corekraft/kore/issues/318)) ([e80063a](https://github.com/corekraft/kore/commit/e80063af434dfa32d5f79f17bb349a05b9ad7d42))
* **harness:** run the skill audit from kb-check in warn mode ([#246](https://github.com/corekraft/kore/issues/246)) ([d38bb65](https://github.com/corekraft/kore/commit/d38bb65cd7959c30a74d0e7e52ba62769983a13d))
* **harness:** scaffold the harness package with a bundled help command ([#227](https://github.com/corekraft/kore/issues/227)) ([5c85672](https://github.com/corekraft/kore/commit/5c85672744360e6774239c975c4d9b9da42f3832))
* **harness:** show cost metrics with trailing averages in the flow report ([#282](https://github.com/corekraft/kore/issues/282)) ([d2b1dfc](https://github.com/corekraft/kore/commit/d2b1dfcf4e7a0522986a834befdee81772cfebb0))
* **harness:** show friction and rework metrics in flow report ([#708](https://github.com/corekraft/kore/issues/708)) ([61d4962](https://github.com/corekraft/kore/commit/61d49627d9c28d3353abdc1c9a9e0927efc0a3d1))
* **harness:** show host pressure by session concurrency in flow report ([#645](https://github.com/corekraft/kore/issues/645)) ([b72fda4](https://github.com/corekraft/kore/commit/b72fda4f694d7ed650bc40fce87a8bfd8d703d95)), closes [#624](https://github.com/corekraft/kore/issues/624)
* **harness:** skip hook tests for a passed staged tree and size the test lock by load ([#361](https://github.com/corekraft/kore/issues/361)) ([7390644](https://github.com/corekraft/kore/commit/7390644f87b3cc8f343300c6b6cffcc9bc6e385a))
* **harness:** stop committing the bundle and load it through a fail-closed launcher ([#345](https://github.com/corekraft/kore/issues/345)) ([aa1a7a9](https://github.com/corekraft/kore/commit/aa1a7a9dfba4d2ea29ea5ad4458d4f1108b939ee))
* **harness:** sync an idea to its github issue, one way and idempotent ([#250](https://github.com/corekraft/kore/issues/250)) ([0ee9790](https://github.com/corekraft/kore/commit/0ee9790e4b6b536a66485cd38385a11ed48d7ad3))
* **harness:** sync the main ruleset in evaluate mode for audit rules ([#310](https://github.com/corekraft/kore/issues/310)) ([710aa2e](https://github.com/corekraft/kore/commit/710aa2e8c345748e6152ed5e402568e5b152982c))
* **harness:** treat .mise.toml as developer tooling in the judge precheck ([#507](https://github.com/corekraft/kore/issues/507)) ([f1c8c33](https://github.com/corekraft/kore/commit/f1c8c338b7ac24f21293c4f62a4a55af1f4fc536))
* **harness:** treat the kore lint config as developer tooling in the judge precheck ([#556](https://github.com/corekraft/kore/issues/556)) ([dfe04c1](https://github.com/corekraft/kore/commit/dfe04c13f588f940a952b986fcccc17bd1cddb9d))
* **harness:** treat the main ruleset JSON as developer tooling ([#600](https://github.com/corekraft/kore/issues/600)) ([c26058d](https://github.com/corekraft/kore/commit/c26058d5a224e4e7b8be12591d035c14d7802820))
* **harness:** treat the pr declaration workflow as developer tooling ([#640](https://github.com/corekraft/kore/issues/640)) ([ecb36b1](https://github.com/corekraft/kore/commit/ecb36b1c58f1decbfc38035f7921215fbf340df5))
* **hooks:** record claude session and tool events in the ledger ([#260](https://github.com/corekraft/kore/issues/260)) ([a211e5f](https://github.com/corekraft/kore/commit/a211e5f3873fada8231ca63ff88ea642d47b572b))
* **images:** add signer swap-key command and live key-swap spec ([#107](https://github.com/corekraft/kore/issues/107)) ([7eb6176](https://github.com/corekraft/kore/commit/7eb617623f057415829e560b0008bffeb3bc9f26))
* **images:** import local images into k3d nodes ([#242](https://github.com/corekraft/kore/issues/242)) ([b382bfa](https://github.com/corekraft/kore/commit/b382bfa0aa3caffbf4ab06f971a42eeb918d0945))
* **images:** prune old per-run registry tags behind the registry-tag-pruning flag ([#650](https://github.com/corekraft/kore/issues/650)) ([f4abc44](https://github.com/corekraft/kore/commit/f4abc4420fc00d6c126a59ebf3c97d165ed81fb2))
* **images:** publish to the registry on k3d without a node shell ([#248](https://github.com/corekraft/kore/issues/248)) ([e336b5f](https://github.com/corekraft/kore/commit/e336b5f0e2320c0109ae8d4fe4cec2a71ab9bb73))
* **judge:** accept a contract once its expand step is proven ([#587](https://github.com/corekraft/kore/issues/587)) ([ee18781](https://github.com/corekraft/kore/commit/ee18781ed6dda4f3e695de82e559a246fdbf9b8c))
* **kore:** refuse a gatekeeper constraint with no enforcementaction ([#584](https://github.com/corekraft/kore/issues/584)) ([a377aa4](https://github.com/corekraft/kore/commit/a377aa465a78ccde41437248c623826d2a036911))
* **kore:** warn on a gatekeeper constraint with no enforcementAction ([#547](https://github.com/corekraft/kore/issues/547)) ([d578bc6](https://github.com/corekraft/kore/commit/d578bc670c30fe0468595e25f8a4542e70e82ea0))
* **local:** migrate images, app and security off minikube ([#309](https://github.com/corekraft/kore/issues/309)) ([808a865](https://github.com/corekraft/kore/commit/808a865e2ec3cc55a26dcdd770afcee9e3822d6d))
* **local:** remove the tunnel domain and its status surface ([#302](https://github.com/corekraft/kore/issues/302)) ([160d3e1](https://github.com/corekraft/kore/commit/160d3e1491bcfb4959310693b7be96b2f1c57689))
* **local:** retire minikube from pins, guardrails, docs and the clean-machine script ([#312](https://github.com/corekraft/kore/issues/312)) ([9a36c25](https://github.com/corekraft/kore/commit/9a36c25fd73e7441f928947d134e6b6a0e658a2f))
* **local:** run the local environment on k3d with the gateway behind the load balancer ([#266](https://github.com/corekraft/kore/issues/266)) ([b2b1872](https://github.com/corekraft/kore/commit/b2b187209f6177dadba065f7389ddd2f8c0b2407))
* **local:** turn the role-tokens flag on in the local overlay ([#602](https://github.com/corekraft/kore/issues/602)) ([c661a1a](https://github.com/corekraft/kore/commit/c661a1aefd6400e6fd4a221cd2569b9e394fe5de))
* **observability:** route notify-only alerts to an email contact point from operator-local settings ([#709](https://github.com/corekraft/kore/issues/709)) ([2deea45](https://github.com/corekraft/kore/commit/2deea451ca96bd68d8d10cb6ff79160b6fdc43c1))
* **ops:** add offline upgrade, CRD, recovery, and inventory checks ([#95](https://github.com/corekraft/kore/issues/95)) ([ed4e8e4](https://github.com/corekraft/kore/commit/ed4e8e494ee4b0f2079629b44bac71b9d4e3cece))
* **platform:** add a target request rate to the ingress measurement ([#732](https://github.com/corekraft/kore/issues/732)) ([0274946](https://github.com/corekraft/kore/commit/02749465ffdbf0805679d0af593adbcd415a65db))
* **platform:** add readiness manifest, gate evidence, and close-on-degrade gate check ([#94](https://github.com/corekraft/kore/issues/94)) ([274f2c3](https://github.com/corekraft/kore/commit/274f2c3f7c85e8cd704dc58d481a0eda510f9ae9))
* **platform:** bind crossplane secret access per application namespace ([#99](https://github.com/corekraft/kore/issues/99)) ([fd26cdf](https://github.com/corekraft/kore/commit/fd26cdfa4d2f6507382f0117c4b60c38ff8784c2))
* **platform:** compose a labelled namespace per service environment behind a flag ([#668](https://github.com/corekraft/kore/issues/668)) ([a26c11d](https://github.com/corekraft/kore/commit/a26c11d939f2040a6898457006482b8d58cb0f06))
* **platform:** compose config delivery values and stream the Argo CD registry credential ([#687](https://github.com/corekraft/kore/issues/687)) ([e20877e](https://github.com/corekraft/kore/commit/e20877e0abf0909450ec2260be9fd2317b581ad2))
* **platform:** define organization and service platform apis behind a flag ([#664](https://github.com/corekraft/kore/issues/664)) ([7594d63](https://github.com/corekraft/kore/commit/7594d632e962364695e2bf8aa1b0fa02bd4e439a))
* **platform:** enrol the agentgateway pod in the ambient mesh behind a flag ([#728](https://github.com/corekraft/kore/issues/728)) ([e1509cd](https://github.com/corekraft/kore/commit/e1509cd027b2ffcf8bff19772bf651f61cbdd838))
* **platform:** enroll managed platform namespaces before the image inventory ([#80](https://github.com/corekraft/kore/issues/80)) ([8f7e32f](https://github.com/corekraft/kore/commit/8f7e32f1f9019c169546953bf4ae32f552b77e8c))
* **platform:** gate admission on Argo CD Application health behind the flag ([#683](https://github.com/corekraft/kore/issues/683)) ([31a6e9a](https://github.com/corekraft/kore/commit/31a6e9ade7978362e1cbeccb782f7724df7464c5))
* **platform:** give each service a default host in the organization's default zone behind a flag ([#670](https://github.com/corekraft/kore/issues/670)) ([3aac285](https://github.com/corekraft/kore/commit/3aac2859845567e67430865deac773063bec90dc))
* **platform:** inventory running platform images before opening the admission gate ([#71](https://github.com/corekraft/kore/issues/71)) ([2624001](https://github.com/corekraft/kore/commit/26240010b82e5f30445a6643fcab8f8393aab51d))
* **platform:** measure the Now platform footprint with an opt-in live spec ([#643](https://github.com/corekraft/kore/issues/643)) ([fff8dd2](https://github.com/corekraft/kore/commit/fff8dd269e92804b8fb1b7f4f1c37498e1f93e70)), closes [#619](https://github.com/corekraft/kore/issues/619)
* **platform:** own runtime-installed crds by api group and audit them in status ([#72](https://github.com/corekraft/kore/issues/72)) ([def93a5](https://github.com/corekraft/kore/commit/def93a5e555d9afde35400e2a4c3ef347b71ea77))
* **platform:** pass the chart and template locks through kore local up into the delivery values ([#700](https://github.com/corekraft/kore/issues/700)) ([f101220](https://github.com/corekraft/kore/commit/f101220d03d02089e1f9165659c473bf5f1d29ad))
* **platform:** patch policy-controller webhook probes through a helm post-renderer ([#303](https://github.com/corekraft/kore/issues/303)) ([ed718c8](https://github.com/corekraft/kore/commit/ed718c89cee64c48e2cf4a0307ce5691ad42202c))
* **platform:** prove the flag-gated agentgateway install and its namespace treatment ([#261](https://github.com/corekraft/kore/issues/261)) ([0af48f8](https://github.com/corekraft/kore/commit/0af48f819da490b2be9db6dce8d7db57fb4b03b1))
* **platform:** record the istio ingress comparison point on k3d ([#320](https://github.com/corekraft/kore/issues/320)) ([f15d81f](https://github.com/corekraft/kore/commit/f15d81f54185abdcf0b902afa9bd8159c64c82bd))
* **platform:** release the gateway before a class change so agentgateway can take it ([#724](https://github.com/corekraft/kore/issues/724)) ([36b5c8e](https://github.com/corekraft/kore/commit/36b5c8e1efc9f6196d5f7bd2f94f117e61eefb5b))
* **platform:** report backup freshness against the recovery point objective ([#108](https://github.com/corekraft/kore/issues/108)) ([9f7f356](https://github.com/corekraft/kore/commit/9f7f356a3eab68edcf77f840cdb011f7e29c6e2b))
* **platform:** report p95 request latency from the ingress load harness ([#703](https://github.com/corekraft/kore/issues/703)) ([5d8fad3](https://github.com/corekraft/kore/commit/5d8fad384000b5b58498a11cdf5cac07952ea1ff))
* **platform:** serve the internal registry over tls and verify it in every client ([#74](https://github.com/corekraft/kore/issues/74)) ([fdd8e00](https://github.com/corekraft/kore/commit/fdd8e007923a04c610232d6f68cae5ead214d817))
* **platform:** serve the platform gateway with agentgateway behind the ingress flag ([#359](https://github.com/corekraft/kore/issues/359)) ([1878d3c](https://github.com/corekraft/kore/commit/1878d3c516fd0df71efed92f3673c8e9628450d5))
* **platform:** skip argocd-owned releases only once kore-config-delivery is deployed ([#686](https://github.com/corekraft/kore/issues/686)) ([398be99](https://github.com/corekraft/kore/commit/398be99fcca5b994ad98cee1edf358aabc17e65d))
* **policies:** audit process.cwd in the harness outside the root resolver ([#283](https://github.com/corekraft/kore/issues/283)) ([33c5413](https://github.com/corekraft/kore/commit/33c5413cb3ed3dba16de16af4bfa45f41e0eee84))
* **policy:** add constraint promotion and rollback commands ([#105](https://github.com/corekraft/kore/issues/105)) ([cde014a](https://github.com/corekraft/kore/commit/cde014a6f6b80e8856675d350240f3c55b441a43))
* **policy:** add promotion evidence, signer trust isolation, and live identity specs ([#85](https://github.com/corekraft/kore/issues/85)) ([9787b4a](https://github.com/corekraft/kore/commit/9787b4a6fcbb3ba6a6903ed475da4107af841141))
* **policy:** require digest-pinned images and read the smoke token from the cluster ([#103](https://github.com/corekraft/kore/issues/103)) ([220ffd3](https://github.com/corekraft/kore/commit/220ffd30d27008d34c831a290a161fd3e8f139ad))
* **portal:** route the portal host to its sign-in proxy only, under platform-portal ([#704](https://github.com/corekraft/kore/issues/704)) ([568643e](https://github.com/corekraft/kore/commit/568643ee3457c33ee5e9d9abddda1589cc6c40a7))
* **portal:** show each service's Argo CD Application and workload in Backstage ([#701](https://github.com/corekraft/kore/issues/701)) ([c068bec](https://github.com/corekraft/kore/commit/c068bec5ba51f0dcc11176789d325c994097ad1c))
* **registry:** rotate registry credentials with an explicit command ([#67](https://github.com/corekraft/kore/issues/67)) ([981b7a0](https://github.com/corekraft/kore/commit/981b7a03e3ebe142c2a73353e9356dd1bdd945c6))
* **release:** build and sign the Backstage image and record it in a verified lock ([#695](https://github.com/corekraft/kore/issues/695)) ([8fe5845](https://github.com/corekraft/kore/commit/8fe5845dae0c37fa3e4d6c5b08b6a3251199978b))
* **release:** publish configuration charts by signed digest with a lock ([#680](https://github.com/corekraft/kore/issues/680)) ([5045c65](https://github.com/corekraft/kore/commit/5045c658f15016317af288581c052d331d9038ef))
* **release:** record both template images by digest in a verified lock attached to the release ([#675](https://github.com/corekraft/kore/issues/675)) ([ddd476b](https://github.com/corekraft/kore/commit/ddd476bbfa5fbf688dc01296497f6bb8bad6072e))
* **runtime:** keep kore safe when many worktrees share one cluster ([#347](https://github.com/corekraft/kore/issues/347)) ([7674845](https://github.com/corekraft/kore/commit/76748456b695bf4400eb07d5bfb468950d1cef45))
* **templates:** add the Kotlin BFF template built with Jib, the Java agent and an AOT cache ([#669](https://github.com/corekraft/kore/issues/669)) ([73913f8](https://github.com/corekraft/kore/commit/73913f8ac4dab9244aa0dce70e5f01e6f53567c2))
* **templates:** add the static frontend template image and sign it on release ([#666](https://github.com/corekraft/kore/issues/666)) ([83045d7](https://github.com/corekraft/kore/commit/83045d7af790391efdf91c3b0ddc05e8fdcd1d64))
* **tofu:** add an offline-validated managed-example stack with exact provider pins ([#104](https://github.com/corekraft/kore/issues/104)) ([08764b5](https://github.com/corekraft/kore/commit/08764b5307cce7ebdf27d8cac202438e5d3ec89f))
* **tunnel:** recover a dead local tunnel on demand and report it in status ([#83](https://github.com/corekraft/kore/issues/83)) ([dabef3c](https://github.com/corekraft/kore/commit/dabef3cce382f9ea363df02f6b1a4fcab9481ef2))
* **workload:** add cpu autoscaling and a disruption budget to the workload chart ([#671](https://github.com/corekraft/kore/issues/671)) ([1c58d9c](https://github.com/corekraft/kore/commit/1c58d9c7fd95623d15511bf5f4633e823e566d45))


### Bug fixes

* **admission:** probe a pod that is not terminating for ephemeral containers ([#111](https://github.com/corekraft/kore/issues/111)) ([709999e](https://github.com/corekraft/kore/commit/709999e163314e75cbda7ab2879e0df5dca4d7cf))
* **agents:** stop sending writer and orchestrator to tools they lack ([#631](https://github.com/corekraft/kore/issues/631)) ([88c1973](https://github.com/corekraft/kore/commit/88c197323e9c3457b66b67f443c83dad0cda1b29))
* **cluster:** wait for api server readiness and retry transient kubectl failures ([#84](https://github.com/corekraft/kore/issues/84)) ([20802bc](https://github.com/corekraft/kore/commit/20802bca7ba69f87c5beb18d5342f685985b73f2))
* **config:** admit the v0.4.0 release subject for the managed mirror ([#64](https://github.com/corekraft/kore/issues/64)) ([8812c63](https://github.com/corekraft/kore/commit/8812c634847f2059f35d962ca63dc9c4be3f77e6))
* **guard:** make the k3d cluster delete deny rules match ([#254](https://github.com/corekraft/kore/issues/254)) ([d9f334d](https://github.com/corekraft/kore/commit/d9f334d06159071d9839b2fe63a420ddbe8aa554))
* **harness:** add hasGlobMatch to the test-budget fs fake ([#463](https://github.com/corekraft/kore/issues/463)) ([7f46ceb](https://github.com/corekraft/kore/commit/7f46cebf90833c62c0134742322be8482fef5d6c)), closes [#462](https://github.com/corekraft/kore/issues/462)
* **harness:** allow the read-only commands the retro hit in the role guard ([#505](https://github.com/corekraft/kore/issues/505)) ([796058d](https://github.com/corekraft/kore/commit/796058d913bfe1bfceb157c091b263cf47e1ecec))
* **harness:** back off the agent start retry under load, naming the cause ([#555](https://github.com/corekraft/kore/issues/555)) ([72f0cd8](https://github.com/corekraft/kore/commit/72f0cd888dc6b5e55a1a88905d9321e5015ab46b))
* **harness:** close the reproduced guard holes and add a bypass corpus ([#351](https://github.com/corekraft/kore/issues/351)) ([ca603c1](https://github.com/corekraft/kore/commit/ca603c192171c6ef445760b000755458fbd15f42))
* **harness:** count a false-to-true strict boolean as tightening ([#599](https://github.com/corekraft/kore/issues/599)) ([8c44269](https://github.com/corekraft/kore/commit/8c442692974e76d7d95a91fb42954c896c522f50))
* **harness:** count orchestrator briefs by the fixed [orchestrator] tag ([#447](https://github.com/corekraft/kore/issues/447)) ([1afb7b1](https://github.com/corekraft/kore/commit/1afb7b1ac15c9b919aec20a3019b9d1c6bd27caf)), closes [#411](https://github.com/corekraft/kore/issues/411)
* **harness:** deliver session notify over a suggested prompt ([#731](https://github.com/corekraft/kore/issues/731)) ([72bf0b9](https://github.com/corekraft/kore/commit/72bf0b907b51685add637fb8c7690611b6a5e38a))
* **harness:** enforce equals-word and let promoted rules block past warnings ([#293](https://github.com/corekraft/kore/issues/293)) ([eb4f267](https://github.com/corekraft/kore/commit/eb4f2674492dbadcbc0a2524c8df0b552bbae7f0))
* **harness:** ignore orchestrator briefs in retro-scan corrections and document loading Monitor ([#348](https://github.com/corekraft/kore/issues/348)) ([e218c03](https://github.com/corekraft/kore/commit/e218c032c981efa4de724152fefdff3c01198a16))
* **harness:** judge a scripts-only manifest change by the whole file ([#459](https://github.com/corekraft/kore/issues/459)) ([50a7875](https://github.com/corekraft/kore/commit/50a7875414d0b65c847947fca777735c63139177))
* **harness:** judge bare globs with variables, ~, and absolute paths ([#585](https://github.com/corekraft/kore/issues/585)) ([5ebb42b](https://github.com/corekraft/kore/commit/5ebb42b53cf0261651eb857c9e6fb6d5e9f0415b))
* **harness:** keep a glob inside a $'...' argument quoted in the bare-glob scan ([#582](https://github.com/corekraft/kore/issues/582)) ([c50be8c](https://github.com/corekraft/kore/commit/c50be8c10710620733b6744cfd32d1c0173ca770)), closes [#531](https://github.com/corekraft/kore/issues/531)
* **harness:** let a writer stage one hook test with git add and git commit ([#580](https://github.com/corekraft/kore/issues/580)) ([ccff510](https://github.com/corekraft/kore/commit/ccff510fc5fc4dd3dd446a5ca7c04fff1dcdae87))
* **harness:** list the plan test-support exports in the testing barrel spec ([#545](https://github.com/corekraft/kore/issues/545)) ([f6f84e4](https://github.com/corekraft/kore/commit/f6f84e4b777963ab7fc64f7802a165017fcb67a3))
* **harness:** name the corrected command when unquoted-glob blocks ([#451](https://github.com/corekraft/kore/issues/451)) ([fb7a5d8](https://github.com/corekraft/kore/commit/fb7a5d8c2d5c1e36b8e571f5c0f3798150f9b8c7))
* **harness:** open the retro window at the retrospective's timestamp ([#446](https://github.com/corekraft/kore/issues/446)) ([02d12c4](https://github.com/corekraft/kore/commit/02d12c4dec59ee2391dfe44072d1a533e1b2cec1))
* **harness:** rank ruleset bypass modes so narrowing a bypass is not a weakening ([#330](https://github.com/corekraft/kore/issues/330)) ([56770c6](https://github.com/corekraft/kore/commit/56770c64d5df635082180c358cdd663d51ec4ea7))
* **harness:** read a features object whose opening brace is on the next line ([#641](https://github.com/corekraft/kore/issues/641)) ([8ea2dc8](https://github.com/corekraft/kore/commit/8ea2dc8eef813644221f63d60119ace85f16c298))
* **harness:** read a quoted diff header and fail closed on one it cannot read ([#452](https://github.com/corekraft/kore/issues/452)) ([d99669e](https://github.com/corekraft/kore/commit/d99669e946d42b425e6872037c5bdd7a2efb1f0e))
* **harness:** resolve bare globs from the directory the command runs in ([#583](https://github.com/corekraft/kore/issues/583)) ([8275ba8](https://github.com/corekraft/kore/commit/8275ba8b29d95cc9065c4ed0debc8a7060d5fd31))
* **harness:** resolve the role-worktree guard's relative paths from the hook's cwd ([#630](https://github.com/corekraft/kore/issues/630)) ([787b23e](https://github.com/corekraft/kore/commit/787b23e77da4f34cfa9cd15cf62aec72ed9b2d25))
* **harness:** retro scan counts only the leading guard tag of a block message ([#632](https://github.com/corekraft/kore/issues/632)) ([6e9c373](https://github.com/corekraft/kore/commit/6e9c373116d31aff0ed984e354d089f803764c2d))
* **harness:** session notify sends nothing while the input box holds unsent text ([#629](https://github.com/corekraft/kore/issues/629)) ([2192aca](https://github.com/corekraft/kore/commit/2192acabea1f82104a71d160d2d812d9af210161))
* **harness:** skip glob characters in bare-glob pattern arguments ([#544](https://github.com/corekraft/kore/issues/544)) ([c08f896](https://github.com/corekraft/kore/commit/c08f89622165220b4d94e68725cb8c59e0cd017a))
* **harness:** strip GIT_* from fixture git and fail kb-check on core.bare true ([#436](https://github.com/corekraft/kore/issues/436)) ([e8bd791](https://github.com/corekraft/kore/commit/e8bd7919bdc80cef2e0b350b8674cd9cad2e47c8))
* **harness:** submit a pasted spawn brief with one enter and count only real skills in retro-scan ([#281](https://github.com/corekraft/kore/issues/281)) ([41b7bc2](https://github.com/corekraft/kore/commit/41b7bc29802bbcd5c717182cebc00aaaca305e4b))
* **harness:** treat developer tooling as no behaviour change in the judge precheck ([#441](https://github.com/corekraft/kore/issues/441)) ([de3ff4a](https://github.com/corekraft/kore/commit/de3ff4a4d3523fb9f7023a6d4ef5fbe9962060b7))
* **harness:** treat kore live helpers as test support in the judge precheck ([#573](https://github.com/corekraft/kore/issues/573)) ([d5ff371](https://github.com/corekraft/kore/commit/d5ff371b4aabf9e067d01ed43ed0a08214776d1c))
* **harness:** treat the integration tier's workflow and setup as developer tooling ([#484](https://github.com/corekraft/kore/issues/484)) ([02b7974](https://github.com/corekraft/kore/commit/02b7974cdf480e24ca8098e268b61a99e0f70f20)), closes [#373](https://github.com/corekraft/kore/issues/373)
* **harness:** treat the release workflow as developer tooling in the judge precheck ([#578](https://github.com/corekraft/kore/issues/578)) ([8959ce4](https://github.com/corekraft/kore/commit/8959ce4770d842c9ad574107956b9f7665798a63)), closes [#404](https://github.com/corekraft/kore/issues/404)
* **harness:** treat tools/kore/integration as developer tooling in the judge precheck ([#525](https://github.com/corekraft/kore/issues/525)) ([1070762](https://github.com/corekraft/kore/commit/1070762f5004ec37f823118e6f007597ce255ed7)), closes [#522](https://github.com/corekraft/kore/issues/522)
* **harness:** warn on a bare glob only when it matches no path ([#453](https://github.com/corekraft/kore/issues/453)) ([29bbbce](https://github.com/corekraft/kore/commit/29bbbce924473de3db92123ef1cc752160101983))
* **hooks:** run husky hooks through the pinned mise toolchain ([#91](https://github.com/corekraft/kore/issues/91)) ([a474391](https://github.com/corekraft/kore/commit/a4743919ec04c7a44b6d5fb0e95914be8e58433f))
* **hooks:** run typecheck and unit tests in pre-commit ([#77](https://github.com/corekraft/kore/issues/77)) ([ed18e9d](https://github.com/corekraft/kore/commit/ed18e9db45296e21f06b61e2b5656d1e67cd70f3))
* **hooks:** scan worktree transcripts and open the retro window on the marker day ([#78](https://github.com/corekraft/kore/issues/78)) ([f39ce84](https://github.com/corekraft/kore/commit/f39ce84c87c3d2e5e4ff17433f0c493efa4e9ea4))
* **images:** reuse the local image when its source is unchanged ([#633](https://github.com/corekraft/kore/issues/633)) ([9675e59](https://github.com/corekraft/kore/commit/9675e59fc3ef993d0c392258cdd6f2e4f548fbe0))
* **judge:** place an overlay hunk in features by the head file ([#667](https://github.com/corekraft/kore/issues/667)) ([4c52926](https://github.com/corekraft/kore/commit/4c5292602eee2dbad08f0f05727159422ea80b49))
* **kore:** add the nine ingress barrel names to the testing barrel spec ([#575](https://github.com/corekraft/kore/issues/575)) ([885b0c5](https://github.com/corekraft/kore/commit/885b0c5764d838d4a3ce9f5b2d44d6a1ddbda681)), closes [#371](https://github.com/corekraft/kore/issues/371)
* **kore:** point the nightly scratch environment at its own values files ([#605](https://github.com/corekraft/kore/issues/605)) ([d0ec662](https://github.com/corekraft/kore/commit/d0ec66287ba90fbefc9810774250095f34a2daa5))
* **kore:** restore the reference signature after the signer swap and run signer last ([#596](https://github.com/corekraft/kore/issues/596)) ([cecb33f](https://github.com/corekraft/kore/commit/cecb33f5c501c8d72a82212b1008fb02722b2494))
* **kore:** stamp the nightly scratch overlay's collector with its own environment and cluster ([#597](https://github.com/corekraft/kore/issues/597)) ([7eb38ae](https://github.com/corekraft/kore/commit/7eb38aea47ef0d52c87ee9db5c3605cff45ad7d6))
* **nightly:** skip measurement-only suites and name them in the summary ([#662](https://github.com/corekraft/kore/issues/662)) ([3f04c49](https://github.com/corekraft/kore/commit/3f04c49b0f787048f93d3a0c0988e621c34f3002))
* **platform:** let the agentgateway proof delete Kore's own AgentgatewayParameters before the CRDs ([#726](https://github.com/corekraft/kore/issues/726)) ([869f7c2](https://github.com/corekraft/kore/commit/869f7c2cafd5b58c1888c3f7087c8d75e9de1b66))
* **platform:** make the agentgateway rollback proof run the operator's uninstalls ([#725](https://github.com/corekraft/kore/issues/725)) ([a41e8b0](https://github.com/corekraft/kore/commit/a41e8b07718a39c31b42fe38a740b356bfc26a30))
* **platform:** report gated-off releases after the components when the class-change flag is on ([#727](https://github.com/corekraft/kore/issues/727)) ([402f2ae](https://github.com/corekraft/kore/commit/402f2ae1cfc523ae39b819d8a406382e64843d2d))
* **platform:** require scheduled ready pods for DaemonSet readiness ([#96](https://github.com/corekraft/kore/issues/96)) ([a25a12a](https://github.com/corekraft/kore/commit/a25a12a81f07efb4bba66fded293257e0e5e847c))
* **policy:** scope workload identity to application namespaces ([#109](https://github.com/corekraft/kore/issues/109)) ([16820c0](https://github.com/corekraft/kore/commit/16820c0067b997af08da2108c8341998a9577f20))
* **runtime:** hold the environment lock for the whole live test process ([#97](https://github.com/corekraft/kore/issues/97)) ([848198b](https://github.com/corekraft/kore/commit/848198b5b9d26e6172a4ff58d432ba3ea4f75ba4))
* **runtime:** retry when the lock is released while a waiter inspects it ([#98](https://github.com/corekraft/kore/issues/98)) ([4014b76](https://github.com/corekraft/kore/commit/4014b76ad7f924d96d114d07e741d779a5490fc2))
* **runtime:** say who a queued mutation waits for and let a queued local up outlast a fresh one ([#360](https://github.com/corekraft/kore/issues/360)) ([82563ba](https://github.com/corekraft/kore/commit/82563baaeede9ab55ebca5f531ab8c9c8c4595b1))
* **secrets:** keep one owner for the token source and roll consumers on rotation ([#110](https://github.com/corekraft/kore/issues/110)) ([4f2bc53](https://github.com/corekraft/kore/commit/4f2bc53e32ad9b3b17892644b9e3b60c10ca5f7a))
* **test:** keep unit tests from signalling real host processes ([#100](https://github.com/corekraft/kore/issues/100)) ([cb1152d](https://github.com/corekraft/kore/commit/cb1152dcd2b0dfdb09a80a56a023d89409319788))
* **tunnel:** stop an unrecorded tunnel leader and tolerate an already-gone group ([#101](https://github.com/corekraft/kore/issues/101)) ([91ef843](https://github.com/corekraft/kore/commit/91ef8431ba2ac2e14644fb8022c5e160cd7f224c))


### Performance

* **hooks:** cap unit-test workers and serialize hook test runs across worktrees ([#284](https://github.com/corekraft/kore/issues/284)) ([e691f12](https://github.com/corekraft/kore/commit/e691f124f85ed1633342d129b5d6afb5d8834f7a))
* **hooks:** run only related tests on commit ([#279](https://github.com/corekraft/kore/issues/279)) ([4a19f91](https://github.com/corekraft/kore/commit/4a19f91ae25bd4934e810ce6decdd3db2e40e024))
* **test:** run unit suites on the threads pool with two workers ([#598](https://github.com/corekraft/kore/issues/598)) ([79df611](https://github.com/corekraft/kore/commit/79df61140297db8521017b711d318e63e7e98b3a)), closes [#405](https://github.com/corekraft/kore/issues/405)


### Refactoring

* **harness:** move the segment checks out of guard-bash ([#546](https://github.com/corekraft/kore/issues/546)) ([aa320f6](https://github.com/corekraft/kore/commit/aa320f6797d279f19c14829ce29c0fde9c3c9e86))
* **harness:** read the guard role lists from one registry ([#581](https://github.com/corekraft/kore/issues/581)) ([456079b](https://github.com/corekraft/kore/commit/456079be0c82452f3f0df566035753a6e60ba81b))
* **harness:** route cross-domain imports through domain barrels ([#422](https://github.com/corekraft/kore/issues/422)) ([#504](https://github.com/corekraft/kore/issues/504)) ([672256c](https://github.com/corekraft/kore/commit/672256c90bfa9f5dbe532e66a478179ffbb3df2c))
* **kore:** route cross-domain imports through domain barrels ([#442](https://github.com/corekraft/kore/issues/442)) ([94b87a2](https://github.com/corekraft/kore/commit/94b87a245988e27d2f58880ea8db6cc7ee53b0a3))
* **kore:** route integration specs through barrels and src/testing ([#591](https://github.com/corekraft/kore/issues/591)) ([79e7244](https://github.com/corekraft/kore/commit/79e7244ea8d6de7ec4d395cef55df943b1d2aa5a)), closes [#579](https://github.com/corekraft/kore/issues/579)
* **platform:** derive the gateway class from the ingress flag ([#238](https://github.com/corekraft/kore/issues/238)) ([e215ef8](https://github.com/corekraft/kore/commit/e215ef8feca01b192bca2fa9cad5a160729a5a13))
* **platform:** migrate platform, runtime and cli fixtures off minikube ([#307](https://github.com/corekraft/kore/issues/307)) ([7daabbe](https://github.com/corekraft/kore/commit/7daabbe61eb5850698f5ed3b2e0f51bdbfac2486))
* **tests:** rename the cluster suites to live tests ([#439](https://github.com/corekraft/kore/issues/439)) ([6a626fe](https://github.com/corekraft/kore/commit/6a626fe35a4879de6ad81c95cabd22acbab26e51)), closes [#372](https://github.com/corekraft/kore/issues/372)


### Documentation

* **adr:** accept the Next ADRs and record the footprint estimate ([#663](https://github.com/corekraft/kore/issues/663)) ([3ff4d02](https://github.com/corekraft/kore/commit/3ff4d027e4c6df37f40bdef965df07433970fa4e))
* **adr:** let integration specs stub a domain's own cluster modules ([#567](https://github.com/corekraft/kore/issues/567)) ([2e31af9](https://github.com/corekraft/kore/commit/2e31af9ad4c32d7da80daf65fa08dcbdbc366a7f))
* **adr:** record the base-first decisions and mark ADRs 0037-0053 proposed ([#341](https://github.com/corekraft/kore/issues/341)) ([f6b5d32](https://github.com/corekraft/kore/commit/f6b5d32434f2d7b017e3de39576df512b15c1ff6))
* **adr:** record the writer sandbox spike and add opt-in macos proving specs ([#352](https://github.com/corekraft/kore/issues/352)) ([2b06b27](https://github.com/corekraft/kore/commit/2b06b276dacc21bad3166f3fa2f81502008e8d1a))
* **adr:** refine ADR 0091 so harness tools may make deterministic steps tools ([#503](https://github.com/corekraft/kore/issues/503)) ([0ed33c3](https://github.com/corekraft/kore/commit/0ed33c38bd75309acf0a5d347555b05cbf6c1220))
* **adr:** require distroless runtime images, builder stages free ([#696](https://github.com/corekraft/kore/issues/696)) ([2bdcbc7](https://github.com/corekraft/kore/commit/2bdcbc7414d190b3aea2b6f4adf1c30be5557073))
* **adr:** split ADR 0041's Next part into ADR 0111 ([#661](https://github.com/corekraft/kore/issues/661)) ([5369bde](https://github.com/corekraft/kore/commit/5369bde2703e881abc9aae14d11ef60209df7ff6))
* **agents:** configure engineering skills for github issues and domain docs ([#122](https://github.com/corekraft/kore/issues/122)) ([4526ed7](https://github.com/corekraft/kore/commit/4526ed7f71f2045abe0950a3bbfc986bad00eed2))
* **agents:** let the judge merge frictionless safety patterns without the owner ([#457](https://github.com/corekraft/kore/issues/457)) ([20bb546](https://github.com/corekraft/kore/commit/20bb54627417e14d8144fd56b9682cdd78ecd2ac))
* **agents:** reference live-run issues with Refs until a green run ([#448](https://github.com/corekraft/kore/issues/448)) ([104916f](https://github.com/corekraft/kore/commit/104916f788ae464daf8d89afac728fd9371b3490))
* **harness:** add retro guidance for workers, spawn holds and skill descriptions ([#350](https://github.com/corekraft/kore/issues/350)) ([f7700a2](https://github.com/corekraft/kore/commit/f7700a27d9fbed332e98b3b7f51d8285cf6d8310))
* **harness:** load Monitor by name in the writer and orchestrator definitions ([#445](https://github.com/corekraft/kore/issues/445)) ([6fd540e](https://github.com/corekraft/kore/commit/6fd540e1ebe68dd64633889b07df2862cb198f9b)), closes [#412](https://github.com/corekraft/kore/issues/412)
* **harness:** map changed paths to the repo skill that covers them in the writer ([#443](https://github.com/corekraft/kore/issues/443)) ([dddb5fd](https://github.com/corekraft/kore/commit/dddb5fd27aad183ae892a77d5df9884a6bad23d6)), closes [#414](https://github.com/corekraft/kore/issues/414)
* **harness:** record the sixth retrospective and its nine accepted proposals ([#407](https://github.com/corekraft/kore/issues/407)) ([27d3abb](https://github.com/corekraft/kore/commit/27d3abbfdeb064862c5b18de6a7fa2ef30f6d87a))
* **ideas:** record the role-tokens verification ([#607](https://github.com/corekraft/kore/issues/607)) ([e304ac0](https://github.com/corekraft/kore/commit/e304ac0b6d8c74972ccc71cee8582b68f50e834e))
* **index:** remove duplicated adr 0056, 0059 and 0060 lines ([#120](https://github.com/corekraft/kore/issues/120)) ([6b9891c](https://github.com/corekraft/kore/commit/6b9891c1892e3dc7433e6dcf735d08313540f3fa))
* **operations:** mark every manual remediation step as a gap with its plan item ([#113](https://github.com/corekraft/kore/issues/113)) ([017b578](https://github.com/corekraft/kore/commit/017b578c331025e1b973ca709157289015cc38f0))
* **ops:** add operations and onboarding guides and a capacity status row ([#89](https://github.com/corekraft/kore/issues/89)) ([338d6bf](https://github.com/corekraft/kore/commit/338d6bff8be7fa630ba1c2e509fb5d378ce82237))
* **plan:** add glossary, adrs 0076-0082, and plans 8-13 for agentic delivery ([#123](https://github.com/corekraft/kore/issues/123)) ([25817e2](https://github.com/corekraft/kore/commit/25817e24631dcdc020afd0fa4da37be8033bc239))
* **plan:** classify every open item as local, managed cluster, or release pipeline ([#79](https://github.com/corekraft/kore/issues/79)) ([c9581f9](https://github.com/corekraft/kore/commit/c9581f97dfc029a4b9f5795263325bc6e8475a38))
* **plan:** hand off the batch 6 proving round and tick the docs remediation exit ([#121](https://github.com/corekraft/kore/issues/121)) ([39a56c3](https://github.com/corekraft/kore/commit/39a56c30203d9409606c53e43a4a65dd67d464c4))
* **plan:** record four plan 15 proofs as not provable ([#730](https://github.com/corekraft/kore/issues/730)) ([b48b270](https://github.com/corekraft/kore/commit/b48b27049c4c797aff297f932804507ce9fe0a8f))
* **plan:** record the 2026-11-09 combined live batch and tick proven items ([#112](https://github.com/corekraft/kore/issues/112)) ([f66085c](https://github.com/corekraft/kore/commit/f66085c994ac21cc720d8151f68c139aaf7440fd))
* **plans:** add the next horizon plan and link it from the index and vision ([#656](https://github.com/corekraft/kore/issues/656)) ([4a007d4](https://github.com/corekraft/kore/commit/4a007d4b39434beae9051b5937c19732ef67ffa7))
* **plans:** lift the test-refactor pause from the plans' next steps ([#588](https://github.com/corekraft/kore/issues/588)) ([7e4c95e](https://github.com/corekraft/kore/commit/7e4c95e485086e1e0b7305851d30cfb25ec5dd4c))
* **plans:** mark plan 9 done with its live proof evidence ([#317](https://github.com/corekraft/kore/issues/317)) ([7572db0](https://github.com/corekraft/kore/commit/7572db0c1df143a2ea63d0d64b84d10d2d1dcafd))
* **plans:** record next actions for plans 11 to 13 before a restart ([#367](https://github.com/corekraft/kore/issues/367)) ([b3d2cd9](https://github.com/corekraft/kore/commit/b3d2cd952b7bfabcb011386e85e8ef1f88aea352))
* **plans:** record plan 14's remaining owner and run waits ([#593](https://github.com/corekraft/kore/issues/593)) ([c6411fd](https://github.com/corekraft/kore/commit/c6411fdd932f5b2a26d2e761b0f65a46fc37c297)), closes [#371](https://github.com/corekraft/kore/issues/371)
* **plans:** record plan 15's merged-behind-flag state after [#700](https://github.com/corekraft/kore/issues/700) and [#701](https://github.com/corekraft/kore/issues/701) ([#702](https://github.com/corekraft/kore/issues/702)) ([53661f8](https://github.com/corekraft/kore/commit/53661f84111393890a371ab269b4e4f1ba3b629b))
* **plans:** record plan 15's outcome against every Next done-when clause ([#699](https://github.com/corekraft/kore/issues/699)) ([192a60a](https://github.com/corekraft/kore/commit/192a60ae093c94ce275e3eec647d4e441e6022e7))
* **plans:** record plans 11, 12 and 14 state after the role-token, ruleset and integration runs ([#706](https://github.com/corekraft/kore/issues/706)) ([9df3b12](https://github.com/corekraft/kore/commit/9df3b127a3f2523aa5b8a7c5ebfb9b44a44ab457))
* **plans:** record plans 11, 12 and 15 state after phase A ([#723](https://github.com/corekraft/kore/issues/723)) ([549082c](https://github.com/corekraft/kore/commit/549082c630b415d461ca488b567e5d90ff563169))
* **plans:** record the afternoon retrospective and its accepted proposals ([#329](https://github.com/corekraft/kore/issues/329)) ([e6fce28](https://github.com/corekraft/kore/commit/e6fce28501d7ca4ba5029e6c3c098297f28a6f26))
* **plans:** record the owner waiver of plan 15's start gates as debt [#659](https://github.com/corekraft/kore/issues/659) ([#660](https://github.com/corekraft/kore/issues/660)) ([d4643aa](https://github.com/corekraft/kore/commit/d4643aa1aff922fe2ad567be1a3fa38c34715559))
* **plans:** record the owner's decisions on plan 15's parked questions ([#705](https://github.com/corekraft/kore/issues/705)) ([fdf1f32](https://github.com/corekraft/kore/commit/fdf1f32e63e4ea6f4929147ed03e950022027a06))
* **plans:** report the plan 10 effect against the plan 8 baseline ([#296](https://github.com/corekraft/kore/issues/296)) ([a2cacb1](https://github.com/corekraft/kore/commit/a2cacb16feb10432e8afe31b114e480831028903))
* **plans:** tick plan 15's admission gate and record this session's decisions and next steps ([#697](https://github.com/corekraft/kore/issues/697)) ([f626e5d](https://github.com/corekraft/kore/commit/f626e5d1c87a967aa815fa46b88a757c89dba8b9))
* **plans:** tick the operator's one-time minikube profile removal ([#316](https://github.com/corekraft/kore/issues/316)) ([5bb84e5](https://github.com/corekraft/kore/commit/5bb84e57e9b73332529d0909a79f8c36c4c11a79))
* **plan:** tick plan 13 steps 2 and 3 after the recorded agentgateway proofs ([#729](https://github.com/corekraft/kore/issues/729)) ([cf0e40e](https://github.com/corekraft/kore/commit/cf0e40e90eddb9f1904b495e86b34cfa951c9380))
* record admission gate, denial, and registry ops live evidence ([#69](https://github.com/corekraft/kore/issues/69)) ([fe33cff](https://github.com/corekraft/kore/commit/fe33cff5c716cd2785ae1467018908461c46bed9))
* record step 7 admission, inventory, and crd ownership evidence ([#73](https://github.com/corekraft/kore/issues/73)) ([eec8dbc](https://github.com/corekraft/kore/commit/eec8dbcc71c13887c1ba0d9ecb82c4597eb16c18))
* record the main ruleset required checks ([#277](https://github.com/corekraft/kore/issues/277)) ([c0fa435](https://github.com/corekraft/kore/commit/c0fa43552ea127300dcbcaa9871b1f67a0eff734))
* retro follow-ups and step 7 handover ([#76](https://github.com/corekraft/kore/issues/76)) ([2e6ad8b](https://github.com/corekraft/kore/commit/2e6ad8b15951ea5b33e45ada2f58e854f09ac219))
* **retros:** record the 2026-11-14 pocock retro findings ([#627](https://github.com/corekraft/kore/issues/627)) ([e3b65ab](https://github.com/corekraft/kore/commit/e3b65abe4ae09068788613a0e93eda8e3a22754d))
* **retros:** record the 2026-11-14 repo retro proposals ([#628](https://github.com/corekraft/kore/issues/628)) ([9116c96](https://github.com/corekraft/kore/commit/9116c963c1d3aaf82b329e2531507d0c45b258f2))
* **skills:** describe the herdr result marker instead of quoting it in briefs ([#75](https://github.com/corekraft/kore/issues/75)) ([936bde7](https://github.com/corekraft/kore/commit/936bde7b6d0cb3d79e1d6a62712e46050dc55218))
* **skills:** give a guard role rule a spec for every role it names ([#557](https://github.com/corekraft/kore/issues/557)) ([da0a825](https://github.com/corekraft/kore/commit/da0a825b03c0bd538e2c8088ddf3ce8072a49f1b))
* **skills:** have spawned sessions broadcast completion to the orchestrator pane ([#90](https://github.com/corekraft/kore/issues/90)) ([1e22bd8](https://github.com/corekraft/kore/commit/1e22bd81ad0121c3acaefb3e70a56d1d4468fa7c))
* **skills:** match agent and skill text to the existing tools and ADR 0097 ([#533](https://github.com/corekraft/kore/issues/533)) ([baa46d2](https://github.com/corekraft/kore/commit/baa46d2970def5a1536e3e1e2314e4d1599a71a0))
* **skills:** move pin-upgrade chart detail to a reference and record tool versus judgement steps ([#245](https://github.com/corekraft/kore/issues/245)) ([b08af12](https://github.com/corekraft/kore/commit/b08af12f91006b43397bf7699104e33a3afc4bae))
* **skills:** prefix orchestrator follow-ups and end review reports with the post command ([#635](https://github.com/corekraft/kore/issues/635)) ([07c2d17](https://github.com/corekraft/kore/commit/07c2d17f6fc93755ec098442a7e799afcd84328e))
* **skills:** record tool versus judgement steps in retro and test-driven-development ([#280](https://github.com/corekraft/kore/issues/280)) ([e844d95](https://github.com/corekraft/kore/commit/e844d9520408a3e130a60a0de1ac181451316834))
* **skills:** tell workers to run only related tests and typecheck locally ([#553](https://github.com/corekraft/kore/issues/553)) ([f9b1f57](https://github.com/corekraft/kore/commit/f9b1f57e2e9e67d1558e42d40f98183050930c95)), closes [#466](https://github.com/corekraft/kore/issues/466)
* **testing:** point plan 14 at the re-sliced tickets and per-domain unconverted lists ([#435](https://github.com/corekraft/kore/issues/435)) ([0fdad02](https://github.com/corekraft/kore/commit/0fdad02a320802ead3d9b45973ab9d26cf5d0f5f))
* **testing:** record the unit, integration and live test tiers and pause feature work ([#406](https://github.com/corekraft/kore/issues/406)) ([be1cf8f](https://github.com/corekraft/kore/commit/be1cf8fc83414109cf07bd23b790fedac08e797c))
* **vision:** add footprint and end-user checks and Next baselines ([#651](https://github.com/corekraft/kore/issues/651)) ([7287706](https://github.com/corekraft/kore/commit/728770699605a1cee429466179812c67fb6b849a))
* **vision:** bring the platform Keycloak and default dashboards into Next ([#647](https://github.com/corekraft/kore/issues/647)) ([23d9cc1](https://github.com/corekraft/kore/commit/23d9cc19a745cdc21696b2c2173f6dfc851a6dbe))
* **vision:** name the real span sources after ADR 0081 ([#649](https://github.com/corekraft/kore/issues/649)) ([3020b0b](https://github.com/corekraft/kore/commit/3020b0b00544f9e1e6b641dd3645376b25b0bcce))
* **vision:** reword the first pillar to name the listed platform components ([#654](https://github.com/corekraft/kore/issues/654)) ([1d955c2](https://github.com/corekraft/kore/commit/1d955c20a086138c7cc2701d1787ad9464f9a052))

## [0.4.0](https://github.com/corekraft/kore/compare/v0.3.2...v0.4.0) (2026-11-09)


### Features

* pin, approve, and mirror the crossplane function packages ([#60](https://github.com/corekraft/kore/issues/60)) ([3c7e7e7](https://github.com/corekraft/kore/commit/3c7e7e7423073ee02566f13ce44b826e952d3d5c))
* roll managed-example platform images to the signed mirror ([#58](https://github.com/corekraft/kore/issues/58)) ([582bccb](https://github.com/corekraft/kore/commit/582bccb8101b4266506d056b4d3f72f0a38fe943))


### Bug fixes

* equalize only the rightmost herdr column and skip layouts it can't read ([#61](https://github.com/corekraft/kore/issues/61)) ([2a90b8a](https://github.com/corekraft/kore/commit/2a90b8afe6b2d4184a834e599eb58e5db1e310bf))
* fail fast on pods stuck creating their sandbox or containers ([#62](https://github.com/corekraft/kore/issues/62)) ([b10fbb7](https://github.com/corekraft/kore/commit/b10fbb7f915114557121ba0687a962cfa0d074b0))


### Documentation

* decide the remaining vision questions ([#57](https://github.com/corekraft/kore/issues/57)) ([11dd7da](https://github.com/corekraft/kore/commit/11dd7da052721e2ed2c7ce1af220bd8dc53a7183))
* record function pins, managed mirror, and fail-fast probe evidence ([#63](https://github.com/corekraft/kore/issues/63)) ([1af9078](https://github.com/corekraft/kore/commit/1af9078b76d1d0b93ec45bb46adf77ac6d5aecb4))

## [0.3.2](https://github.com/corekraft/kore/compare/v0.3.1...v0.3.2) (2026-11-09)


### Documentation

* add platform vision board ([#49](https://github.com/corekraft/kore/issues/49)) ([0ed2575](https://github.com/corekraft/kore/commit/0ed25753a9b78b004d4506ffc19a1480783b98bb))
* record fresh-profile, idempotency, and mirror evidence for step 7 ([#55](https://github.com/corekraft/kore/issues/55)) ([2f4af0c](https://github.com/corekraft/kore/commit/2f4af0c368576d6e742871505624746b364e73c6))

## [0.3.1](https://github.com/corekraft/kore/compare/v0.3.0...v0.3.1) (2026-11-09)


### Bug fixes

* **release:** link each mirror package to the repository before copying into it ([#52](https://github.com/corekraft/kore/issues/52)) ([5dd83df](https://github.com/corekraft/kore/commit/5dd83df06639f69f373c0b93e6f7859e025a3de4))
* skip helm upgrades of unchanged configuration and app releases ([#53](https://github.com/corekraft/kore/issues/53)) ([3d84606](https://github.com/corekraft/kore/commit/3d8460646a0676ce0ec595b9520f61b3f98b146c))

## [0.3.0](https://github.com/corekraft/kore/compare/v0.2.0...v0.3.0) (2026-11-08)


### Features

* **catalog:** require webhook readiness for admission controllers ([47788e0](https://github.com/corekraft/kore/commit/47788e0c3fc46f33067f0628344842bce52566fe))
* check every installed crd has one catalog owner ([78bb7c0](https://github.com/corekraft/kore/commit/78bb7c00d9bde703b3981c8b13481f84ba027810))
* check every installed crd has one catalog owner ([bb13a02](https://github.com/corekraft/kore/commit/bb13a0255c1daa6ff884287018bc2c77a2b9fb40))
* check rollout feasibility and smoke-run kore chart containers ([#51](https://github.com/corekraft/kore/issues/51)) ([112df2f](https://github.com/corekraft/kore/commit/112df2f211db7515b8561cb1b0532616954c9f7b))
* equalize spawned herdr session panes after each split or close ([bb58a7b](https://github.com/corekraft/kore/commit/bb58a7baa739c68e1c8f545c6a1f9b3e710db786))
* equalize spawned herdr session panes after each split or close ([e6b80c3](https://github.com/corekraft/kore/commit/e6b80c3c99d9290b885eabb0445d1dd499cd12ef))
* fail fast on fatal pod states during component install and readiness ([#50](https://github.com/corekraft/kore/issues/50)) ([97292c5](https://github.com/corekraft/kore/commit/97292c5f1579ac5c11ce9a4efe163db528d44340))
* pin every platform image by digest and approve it for mirroring ([#47](https://github.com/corekraft/kore/issues/47)) ([25dcf6b](https://github.com/corekraft/kore/commit/25dcf6b90478b6192fa23f93de99b0a6fa49bcc8))
* **platform:** check webhook configuration readiness ([c2dadcf](https://github.com/corekraft/kore/commit/c2dadcfc98237b19921e1b5277318add68414306))
* **platform:** check webhook configuration readiness ([0a87dfc](https://github.com/corekraft/kore/commit/0a87dfc0fecf795bdcc68bfdff30fc2d728a7cd3))
* **registry:** authenticate and authorize the oci registry behind a proxy sidecar ([#46](https://github.com/corekraft/kore/issues/46)) ([6c2a459](https://github.com/corekraft/kore/commit/6c2a459bf448074d8546a8bfae122045e19503f6))
* **release:** mirror approved platform images with signed digests and a lock ([818b7d5](https://github.com/corekraft/kore/commit/818b7d514b892d71f820dd0e6a4a020a8b2e5418))
* **release:** mirror approved platform images with signed digests and a lock ([df41713](https://github.com/corekraft/kore/commit/df4171381148b0c74e352a3330d31d821a91b628))


### Bug fixes

* silence herdr resize output in the equalize script ([5019158](https://github.com/corekraft/kore/commit/5019158b2fe81aa84ff10de5d3f751b346b457ba))
* trust the v0.2.0 release subject ([7989246](https://github.com/corekraft/kore/commit/79892462eb020ca1828adadbb4ca82be6cf3fc13))
* trust the v0.2.0 release subject ([1f7864d](https://github.com/corekraft/kore/commit/1f7864d7a8a936f665e1a9a9a6d57c83c824e7bf))
* write the equalize script in node so it runs where zsh is absent ([7524c91](https://github.com/corekraft/kore/commit/7524c911ad3a86d09350526fff35570b03e9c19d))


### Documentation

* **adr:** refine 0016 with webhook readiness ([abf8c8a](https://github.com/corekraft/kore/commit/abf8c8a3d88373ddfb8fbb24a97a434f8fe41a5d))
* make it just works a principle and a review check ([#48](https://github.com/corekraft/kore/issues/48)) ([154d7f3](https://github.com/corekraft/kore/commit/154d7f37e8d2e3d5df07e1a28875435d5af7e7c0))
* record step 7 progress from crd ownership, webhook readiness, and mirror work ([#45](https://github.com/corekraft/kore/issues/45)) ([383ee13](https://github.com/corekraft/kore/commit/383ee1397f79ca5b59eb5de9646b3a9fcc651028))

## [0.2.0](https://github.com/corekraft/kore/compare/v0.1.1...v0.2.0) (2026-11-08)


### Features

* enforce image admission in the local environment ([9443d33](https://github.com/corekraft/kore/commit/9443d339a4bff22f8935fb1071e7c87f8e0ef815))
* enforce image admission in the local environment ([bc67002](https://github.com/corekraft/kore/commit/bc6700225e4c230183af2d136103f013cf4fe055))
* enroll application namespaces in image admission in warn mode ([a1020a6](https://github.com/corekraft/kore/commit/a1020a6534828082c76fc2b084019111ec1f2bff))
* enroll application namespaces in image admission in warn mode ([e9fbe3d](https://github.com/corekraft/kore/commit/e9fbe3db8e7b7fba1974c2305626974503fc2de7))


### Bug fixes

* bind reference dashboard panels to their signal's datasource ([c4c1140](https://github.com/corekraft/kore/commit/c4c1140825d397208d5e23737b29ead44e51cc88))
* bind reference dashboard panels to their signal's datasource ([72d21f7](https://github.com/corekraft/kore/commit/72d21f74dd8742f9f5fed79d27ed6fee75368f58))
* repair grafana tempo port and reference dashboard metrics ([72df634](https://github.com/corekraft/kore/commit/72df6346ec5318695481b2d88eedcdc615550bd7))
* repair grafana tempo port and reference dashboard metrics ([7c577ae](https://github.com/corekraft/kore/commit/7c577ae85e7766b9b628bd6e7ff28be4a80f9cf8))
* sign local images in legacy format and derive no-match policy from trust mode ([140fde9](https://github.com/corekraft/kore/commit/140fde9f318988c443f0dba4f40075c60dd6ed31))
* trust the v0.1.1 release subject, the first published image ([ff3497e](https://github.com/corekraft/kore/commit/ff3497e75568a750991e87153f47ece21349edb6))
* trust the v0.1.1 release subject, the first published image ([4694bb2](https://github.com/corekraft/kore/commit/4694bb262fc4bd703b09cd2d826454ac6a704b0d))


### Documentation

* point the step 7 handoff at publishing the release image ([c42d45d](https://github.com/corekraft/kore/commit/c42d45d5a4217725b70342ba5c206c3e2545aed8))
* point the step 7 handoff at publishing the release image ([c09f371](https://github.com/corekraft/kore/commit/c09f371881a01ab07e697872cc9376bfe511ebe3))
* record live image admission enforce-mode evidence ([e50afe6](https://github.com/corekraft/kore/commit/e50afe6027ceb1576d238782f53c3f0f611b06db))
* record live image admission warn-mode evidence ([95c5d63](https://github.com/corekraft/kore/commit/95c5d633b88273c2c5a00b394111010bebf28c17))

## [0.1.1](https://github.com/corekraft/kore/compare/v0.1.0...v0.1.1) (2026-11-08)


### Bug fixes

* label the reference image with its source repository ([7a67f66](https://github.com/corekraft/kore/commit/7a67f66c567955449d981c02efab7c575d7c08ac))
* label the reference image with its source repository ([67ea0f0](https://github.com/corekraft/kore/commit/67ea0f0933fe411f60bfb0f15959c19325dd32b1))

## 0.1.0 (2026-11-08)


### Features

* add a digest-pinned seed manifest and reject unrecorded seeds ([f8c4603](https://github.com/corekraft/kore/commit/f8c4603914de6a2a4a5d3fa6f772900e82eceae7))
* add a digest-pinned seed manifest and reject unrecorded seeds ([43ffc43](https://github.com/corekraft/kore/commit/43ffc43107e217d3a7fe93c3f0d5b5f0a46c8338))
* add a validated image trust authority and render clusterimagepolicy from it ([6c1fa73](https://github.com/corekraft/kore/commit/6c1fa73299d090475005cc2416321af70fd8604c))
* add agent primitives: operations journal, append-only guard, turn deltas ([792ac05](https://github.com/corekraft/kore/commit/792ac0512f038f7d4039a49665b9ad0752bdf290))
* add authorizers and add opa to istio ([06ac949](https://github.com/corekraft/kore/commit/06ac949df81f9c8e38fb241b1683f616d242af17))
* add context hygiene to the agent harness ([c8d7666](https://github.com/corekraft/kore/commit/c8d7666377e654a58950a3eaee42ab70ea204f14))
* add deterministic retrospective scan with prune and promote signals ([eafd408](https://github.com/corekraft/kore/commit/eafd4080f73703cbd47660d2d1208b26d35ed3e5))
* add encrypted local export and restore of retained data ([081aaf0](https://github.com/corekraft/kore/commit/081aaf0d3d7368d4af3c29f0425969e1c5270610))
* add kb-check for links, index, frontmatter, and docs headers ([3d68f06](https://github.com/corekraft/kore/commit/3d68f0607f165ec91d13621bd181dc2622feaef5))
* add keyless signing release workflow ([5e044ac](https://github.com/corekraft/kore/commit/5e044acf94691d72180ab912b9ed39286e475fd8))
* add local toolset ([26b5b40](https://github.com/corekraft/kore/commit/26b5b40304091f69d94ad2e6c4e37bab12683815))
* add lock ([2ff34f0](https://github.com/corekraft/kore/commit/2ff34f0af212b87815fa22c51b4fb1bc0fc0aa5e))
* add mesh, retention, rbac, and secret gatekeeper policies in audit mode ([5359ee2](https://github.com/corekraft/kore/commit/5359ee2f76708901218cd7fe548ff7511f9fab69))
* add operations journal for mutating commands ([44eae1e](https://github.com/corekraft/kore/commit/44eae1e3a094953bea9542503e5ec56f2121b958))
* add pinned security and quality scans ([69303f3](https://github.com/corekraft/kore/commit/69303f36f9c6169beb63adca61b2a1761da0131d))
* add pinned security and quality scans ([ec7d3bc](https://github.com/corekraft/kore/commit/ec7d3bce91a5edf294a26f655af1b4b144b74a55))
* add sigstore policy controller as a bootstrap component ([3773e3c](https://github.com/corekraft/kore/commit/3773e3c0fabb1f4f3ba5e89dc11bb5512ba2f32e))
* add zero trust plan ([b692d0b](https://github.com/corekraft/kore/commit/b692d0bfdffbdb09090b6dce44b972bcdc16d31a))
* authenticate reference app database access and add migration job ([0348796](https://github.com/corekraft/kore/commit/03487961959f157fe7f50a5179ddd09a608f9fb8))
* brief every active plan with upcoming steps and link domains to docs ([098a344](https://github.com/corekraft/kore/commit/098a3440fdb83925618db5449d82b3688b4a7e4d))
* close agent harness exit criteria and apply first retrospective ([bdf1e87](https://github.com/corekraft/kore/commit/bdf1e87ab51370247b40b80cb551ce89ce210730))
* close offline open items in the implementation plan ([5209f31](https://github.com/corekraft/kore/commit/5209f3162d2b03ad3f5c4a914c312602af163191))
* close second batch of offline plan items ([0eec244](https://github.com/corekraft/kore/commit/0eec244a8f0e741a911da2fb0a7608b1587596ba))
* deploy the tested opa bundle with masked decision logs ([a2ffc3a](https://github.com/corekraft/kore/commit/a2ffc3a622051dca5ae0b6a396b2c41ee4e6ce8f))
* derive every registry consumer from one per-environment registry.address ([75e6f9b](https://github.com/corekraft/kore/commit/75e6f9b49f7866ed5ad9f11159129aa3ef97c5d6))
* derive every registry consumer from one per-environment registry.address ([b661de2](https://github.com/corekraft/kore/commit/b661de2f34d0857a08a893e283f462c4fdaf1613))
* encrypt local sops secrets to the local age recipient ([fb514cb](https://github.com/corekraft/kore/commit/fb514cb96ce9352927f9dfa2d6e4bb9a4889aede))
* enroll application namespaces in the ambient mesh from app up ([9952822](https://github.com/corekraft/kore/commit/995282280669afac224931ee9be8c6b520b7ec76))
* evaluate readiness in status and wait on full gateway and trust conditions ([952d3b5](https://github.com/corekraft/kore/commit/952d3b5032a91c1408657041562fa42fee820a16))
* force helm conflicts per component for self-managing controllers ([6d7cbd3](https://github.com/corekraft/kore/commit/6d7cbd3214bdac7c22963e29803bf90ab03424dd))
* grafana loki ([419ece9](https://github.com/corekraft/kore/commit/419ece977564638a7ca8c13bae5f7a3437b5b40a))
* initial run ([f39afd9](https://github.com/corekraft/kore/commit/f39afd9c87b40b4e347f6cbefe85990057e07b97))
* initialize repo with a plan ([81da1ba](https://github.com/corekraft/kore/commit/81da1baa22bb2796229132a001fa5d157312fe81))
* install crossplane functions as their own release with readiness checks ([56cc074](https://github.com/corekraft/kore/commit/56cc074ac7a1142b92066cabe696d10147a322be))
* make plans, decisions, and skills reachable for agents ([1fd06ee](https://github.com/corekraft/kore/commit/1fd06ee95b6e2847217ba0568edd37ab15797c2d))
* make the harness check and maintain itself ([2588a74](https://github.com/corekraft/kore/commit/2588a748d87cea3f62f1a1098ac9b87b983542f6))
* modify platform ([6662c8d](https://github.com/corekraft/kore/commit/6662c8d94a81e0021d5a2db469541e29cfed0c87))
* pick the model per role when spawning herdr sessions ([a3c697a](https://github.com/corekraft/kore/commit/a3c697ad1b82f533cd18193944680a46dc1b124d))
* pick the model per role when spawning herdr sessions ([670c595](https://github.com/corekraft/kore/commit/670c595ce1c9fc6f073b669fd603299f1bbfb95a))
* pin registry and policy controller images by digest ([f2e5171](https://github.com/corekraft/kore/commit/f2e5171bc6cbff2aaf16bb3a47f30c34fc26fd60))
* record eval history and warn on stale documents ([502c488](https://github.com/corekraft/kore/commit/502c488e4b70455ecfb277bfef8fe9d32a09597d))
* redact secret values from rendered platform output ([9309724](https://github.com/corekraft/kore/commit/930972423f612cbf4f82a8ade37971c740af861c))
* reduce operator load in the agent harness ([cd4f741](https://github.com/corekraft/kore/commit/cd4f741572092962f1222f5757d7e31a4afbf159))
* reduce operator load in the agent harness ([70aeb81](https://github.com/corekraft/kore/commit/70aeb816b6a61a788e6c65d24af6214bd6976b95))
* render application charts with common values in portability validation ([f04a84c](https://github.com/corekraft/kore/commit/f04a84c5e1e83b0f6da2eb2b07ec499857d9c996))
* reorganize packages into domains ([f9e6742](https://github.com/corekraft/kore/commit/f9e674211a75e1d3a5734d1d61c3c51924b589f0))
* report changes between turns and journal state in the session brief ([ab9296b](https://github.com/corekraft/kore/commit/ab9296ba934d4524d7161b255c1a9286f0b3fb6f))
* require a readiness check on every catalog component ([6027839](https://github.com/corekraft/kore/commit/6027839e1c5ee36b8f92837b6008fbc07486675b))
* rewire the local registry address from a declared service range ([db8ac43](https://github.com/corekraft/kore/commit/db8ac436ec1be9e4e726265dc21f50cbb1bcaec5))
* running infra ([4f76b27](https://github.com/corekraft/kore/commit/4f76b27f573d6f2ca0bc055b8a36ed63734a16d4))
* scope postgresql api rbac, project database status, label retained pvcs ([0c91526](https://github.com/corekraft/kore/commit/0c91526c2d612d587863a0f174f913d40571993e))
* self-healing registry address and a live-proven export and restore ([f0acf5b](https://github.com/corekraft/kore/commit/f0acf5b9f1c4ee84c6c9df6f0c1fe8e11d3d0fd4))
* sign release images by digest with keyless cosign on version tags ([13604b3](https://github.com/corekraft/kore/commit/13604b34067f875fae94d62d0f438a778191788a))
* split plan into two ([4555d03](https://github.com/corekraft/kore/commit/4555d0346f2eec92bf347b64ce87c5f8828cb1f3))
* tag releases automatically with release-please ([e459ff3](https://github.com/corekraft/kore/commit/e459ff37afba10a1f9c1a7330339205988e14454))
* tag releases with release-please and sign at the tag ([85ba8b6](https://github.com/corekraft/kore/commit/85ba8b615fd0e0c89a19e9543291e1fdd81c76cb))
* update tools to latest versions ([ff8b4f5](https://github.com/corekraft/kore/commit/ff8b4f54b2b500f628582f2e0f12f30b59e06312))
* upgrade observability charts to latest stable releases ([e7409e9](https://github.com/corekraft/kore/commit/e7409e9daf0d5d62f56433f0304f2381df7c908d))
* upgrade platform controllers to latest stable releases ([942cdd2](https://github.com/corekraft/kore/commit/942cdd2c8861b7dc9bf3b4d18fa42e65dd3f75f9))
* upgrade registry, opa-envoy, and reference base images ([f8d1fae](https://github.com/corekraft/kore/commit/f8d1fae79cadc40b85add4cbcbee73bc24f980be))
* warn on hand edits to append-only history and journals ([d890555](https://github.com/corekraft/kore/commit/d890555322178cc1b05d6cd8627d7dddb68a03cc))
* wire collector metrics, rules, dashboards, node agent, and istio tracing ([8ee8dab](https://github.com/corekraft/kore/commit/8ee8dab167c053b9f4ba4bc45e0845e024df66cd))


### Bug fixes

* align retro scan boundary, merge corrections, and detail command failures ([e52fa26](https://github.com/corekraft/kore/commit/e52fa26c2e33d82006373250c68f09abfcfe7a8d))
* allow intended secret sources and controller-owned secrets in the secrets audit ([0c452ca](https://github.com/corekraft/kore/commit/0c452cab9a7d2155a44c62dacba2edeaaa8014c4))
* allow policy controller webhook serving certs in secrets audit ([501c6a8](https://github.com/corekraft/kore/commit/501c6a80913b4e4b8a65f6257993cf3586832ddf))
* allow policy controller's own webhook serving certificate in the secrets audit ([c46533a](https://github.com/corekraft/kore/commit/c46533addd416932508cc14c6e826f0824630076))
* always print the retained report for app down --json ([5377eb7](https://github.com/corekraft/kore/commit/5377eb75b7aa2fa76e02f9ad9139e1c4fd252fad))
* check release history after any failed helm upgrade ([d46040c](https://github.com/corekraft/kore/commit/d46040ce8a3da3f80e2ee88d7b6df64b9360d1d0))
* converge the local bootstrap on a fresh profile ([3ace080](https://github.com/corekraft/kore/commit/3ace080ab2589645f34d4233509cfd11d8e22035))
* count a repeated prompt as a correction only with a correction word or a prior failure ([3019dc4](https://github.com/corekraft/kore/commit/3019dc4e7478e8356a8d17bb6b7d93e2013a43e6))
* define real snapshot pruning deps in delta hook ([6469404](https://github.com/corekraft/kore/commit/6469404a1aa9d243459877f087d5ee33f3464507))
* install the postgresql api and opa authorizer after bootstrap ([d28787e](https://github.com/corekraft/kore/commit/d28787e177d0c408b779c1749eb7e7360228e8a5))
* keep cosign.pub out of the cwd and skip mkcert -install when the CA is trusted ([623c39a](https://github.com/corekraft/kore/commit/623c39a466d59179a2e96b4d4f71c39dff28d360))
* keep database pods out of the mesh and limit database env to the api ([8da3927](https://github.com/corekraft/kore/commit/8da3927d8e4a766ce397c685b4866bfa8e94aa57))
* keep docs and the kb-check cli test in step with the refactor ([3778437](https://github.com/corekraft/kore/commit/37784378bdb87c057e265563124d2807a53e5d70))
* keep eval fixtures out of principles-review findings ([9a48f1c](https://github.com/corekraft/kore/commit/9a48f1ccdcaab952a8b337c84fa18a625bd5e3f1))
* keep the local signing key in a cluster secret instead of on disk ([f03a30f](https://github.com/corekraft/kore/commit/f03a30f54d1b1be00ee298f445b03b5c1e8d206e))
* keep the oci-registry claim on kore-standard and never wait on mounted claims during purge ([1a17fa2](https://github.com/corekraft/kore/commit/1a17fa25393f7b8dcc8992612d2fddcda0e9df87))
* label observability claims and apply the 2026-11-08 retrospective ([3c507f6](https://github.com/corekraft/kore/commit/3c507f605a3377fbff9087bddabd4d336abcb3fa))
* label observability claims retention delete ([b9aba72](https://github.com/corekraft/kore/commit/b9aba72c9dd6840713cfd4cd037f6f6b0227f424))
* label the oci-registry claim as retained data and spec the storage classes ([b659faa](https://github.com/corekraft/kore/commit/b659faa765d41dfc616f628392bd374c9a0dc9f3))
* let helm take back controller co-owned fields on upgrade, per component ([bb5fb01](https://github.com/corekraft/kore/commit/bb5fb013782dfefb7d63cb534b867d2b549ee10f))
* make app down idempotent and warn on a failed retained query ([fd07ffc](https://github.com/corekraft/kore/commit/fd07ffc4cba774ee32fc20cd58fc9854b88a704c))
* match failure keywords as whole words and skip Markdown or code lines ([8875392](https://github.com/corekraft/kore/commit/8875392b2406ba3d2823fa7a7a99d20219a4886b))
* pin policy controller images for every environment and narrow trust error handling ([5e4b63b](https://github.com/corekraft/kore/commit/5e4b63b371ac3059e6690cdb32358ff7aa56c7f2))
* point otlp endpoints at the otel-collector service ([80530ee](https://github.com/corekraft/kore/commit/80530eef7f7d44bfd8830426e58be2fad9273079))
* prove observability config readiness by its configmaps ([852bf51](https://github.com/corekraft/kore/commit/852bf51dd7c1a9b93fe714c2f639675be231f2da))
* prove policy releases by the objects they apply ([09b5111](https://github.com/corekraft/kore/commit/09b5111fdb005aabf9f278aa20f029ed56664e5f))
* prune delta snapshots older than two weeks ([b972c94](https://github.com/corekraft/kore/commit/b972c948affe531e27d5b4ceea12912608a95109))
* publish a public-key-only secret for the local image policy ([c8f4f91](https://github.com/corekraft/kore/commit/c8f4f91db8794e121d6a95a842f49e8196f618a4))
* recover environment locks left by dead owners ([15cca00](https://github.com/corekraft/kore/commit/15cca002a3d5240f356a1dfaa169ea4b360a7d32))
* recreate the public schema with postgresql defaults on overwrite restore ([1b368d7](https://github.com/corekraft/kore/commit/1b368d7f6a6041f7284672dc5743392c3681b2e8))
* redact secret-looking key=value arguments in the journal ([faccc6f](https://github.com/corekraft/kore/commit/faccc6f66d0d0023b3ea87a626af2427f3d16995))
* refuse cluster destroy when retained data cannot be queried ([f41975a](https://github.com/corekraft/kore/commit/f41975abfd6c2f219c5e9b0f1eebee77a972c6be))
* registry ([1a83d33](https://github.com/corekraft/kore/commit/1a83d33c69ac274cc699964e0c6aca82a498de95))
* reject unknown actions before taking the lock or journaling ([79df752](https://github.com/corekraft/kore/commit/79df752b6f679a1bf447ec552d6170905832d903))
* require --purge-data to purge retained data on local down ([29f7c23](https://github.com/corekraft/kore/commit/29f7c23998ecf9d46dd82fba330c65dac088396f))
* require only the clusterrole for postgresql rbac readiness ([ff87b42](https://github.com/corekraft/kore/commit/ff87b427dff987c334ff8c8bdca10b305df9e8ad))
* resume a helm release whose first install was interrupted ([07d33f1](https://github.com/corekraft/kore/commit/07d33f18f4c134637efbcc0d442b7a0d2975576b))
* retry only not-yet-there errors while polling readiness ([e99bb0e](https://github.com/corekraft/kore/commit/e99bb0eaea9ea35066b8c296a299a235b8df0aa3))
* skip unreadable journal files in the session brief ([a126c57](https://github.com/corekraft/kore/commit/a126c57e3ac275c9c97bfc9bef0d33daf5261c87))
* start releases at 0.1.0 instead of release-please's 1.0.0 default ([d71c3e5](https://github.com/corekraft/kore/commit/d71c3e59904f25cdf0627e8a3731f659311a884d))
* start releases at 0.1.0 instead of release-please's 1.0.0 default ([e8f504f](https://github.com/corekraft/kore/commit/e8f504f7f62205f5311b8425bf3c71e752c1a15d))
* stop bare-glob flagging special parameters like $? ([d5a86fb](https://github.com/corekraft/kore/commit/d5a86fb456f99bdb473d1e6c30205fd652e99557))
* stop the secrets audit flagging intended source and controller secrets ([5c22c50](https://github.com/corekraft/kore/commit/5c22c507f99c8c01f42f2e78a201463c130ced05))
* summarize command failures by their first error-looking line ([83f49bc](https://github.com/corekraft/kore/commit/83f49bcc090af19b3bca766b0bbf81fd30deb13c))
* surface unreadable seed component values instead of ignoring them ([b634c21](https://github.com/corekraft/kore/commit/b634c21a6404f3f035084de30acfe2d48de7f944))
* upgrade deployed releases whose desired state changed ([b8f57ce](https://github.com/corekraft/kore/commit/b8f57ced85d6c95d1fb2060d0d0d2a9238a723fb))
* upgrade deployed releases whose desired state drifted on resume ([2769568](https://github.com/corekraft/kore/commit/2769568a6f485f7d18c1d9cbf5fa2f66876718d1))
* use renamed collector component names and bound operator resources ([f96c9e5](https://github.com/corekraft/kore/commit/f96c9e5f845693613745ba860279cba1de0d2809))
* wait for a clusterimagepolicy to report ready instead of a rollout ([c781ae0](https://github.com/corekraft/kore/commit/c781ae0ffce394cdd50c65c0cea5db2171a98b14))
* wait on the otel-agent-agent daemonset the chart creates ([dc3b2af](https://github.com/corekraft/kore/commit/dc3b2af64a7172f6f0eca9253f390960995bfd94))
* warn on removing or moving the journal directory and its parents ([f5013b7](https://github.com/corekraft/kore/commit/f5013b7889dd08cc03cbdb56c866efcde8df20a7))
* write prometheus extra scrape configs as block-sequence yaml ([c6cfcbb](https://github.com/corekraft/kore/commit/c6cfcbb3e5965a2dfa7272363fa90e68ae5a7051))


### Refactoring

* dispatch cli commands through a table of small handlers ([fc3512a](https://github.com/corekraft/kore/commit/fc3512ae2235b9ba8cd9f9772c0f6d4db931f4be))
* split app up into verify, stage, install and readiness steps ([6056002](https://github.com/corekraft/kore/commit/6056002317b17162ed43f1f967653c4e944d3be7))
* split config validation into table-driven checks ([45e9b5b](https://github.com/corekraft/kore/commit/45e9b5bbbc8a7617392a196a94833ed1be98a248))
* split doctor into one function per check ([00ffedc](https://github.com/corekraft/kore/commit/00ffedcb338e23da755ca94fc723cfafa0188eed))
* split local signing, secret sync and trust install into named steps ([3c7f7ec](https://github.com/corekraft/kore/commit/3c7f7ec4361ea7a4d5ede6331fa3c36dfdedd66a))
* split lock recovery, retained-data checks and oversized specs ([475b029](https://github.com/corekraft/kore/commit/475b0290dfe6c5545dbb9886454b5b425a3b291f))
* split oversized config, cli, and tunnel specs by behavior ([de38657](https://github.com/corekraft/kore/commit/de3865751dd29517e932341d3170aefae1919b9e))
* split platform into focused modules and specs ([8f30682](https://github.com/corekraft/kore/commit/8f3068286c237f4ada040543d4ea053811a23677))


### Documentation

* add agent primitives plan ([53ddc4d](https://github.com/corekraft/kore/commit/53ddc4da4e480b6490979da03b7c93edc481db4d))
* add knowledge index, plan frontmatter, and knowledge plan ([636edd4](https://github.com/corekraft/kore/commit/636edd46729d8836550782e0c831e939a0c7c61f))
* add self-maintenance plan ([4e27695](https://github.com/corekraft/kore/commit/4e276951eea7bff32450e4234385d3cdf3b6551e))
* anchor spawn-session wait patterns to their own line ([db6b50f](https://github.com/corekraft/kore/commit/db6b50f7ae3c7099ff3175dccd6f54a8a76a5148))
* audit the implementation plan against the code ([cf34201](https://github.com/corekraft/kore/commit/cf342011b92ac7b81a345ba5f9637f598788c0ea))
* close the self-maintenance plan ([31ae8db](https://github.com/corekraft/kore/commit/31ae8db849ec505bb08ff405252db471176de658))
* describe the herdr pane layout and prompt pitfalls in spawn-session ([4ebfc24](https://github.com/corekraft/kore/commit/4ebfc24493d0794cb9025b6811fbe6f9bf1c7ae9))
* extract plan decisions into adrs 0002-0015 ([a17220c](https://github.com/corekraft/kore/commit/a17220c56f4896acacf9d49e4b5d64e891c49de1))
* format plans with prettier ([ec25776](https://github.com/corekraft/kore/commit/ec257769db1592ec58305a3d2536ced0044d49c1))
* give judging to opus and implementation to sonnet or haiku in spawn-session ([e171104](https://github.com/corekraft/kore/commit/e1711048797eca7695697c8a7fa3510c413bfe95))
* keep opus in the main session and default spawned sessions to sonnet or haiku ([e220ee0](https://github.com/corekraft/kore/commit/e220ee08bd40494e7a1f95a1d6c023ea13fa75f5))
* name herdr sessions after their subject ([96e4691](https://github.com/corekraft/kore/commit/96e46915b5f0fd27f3654b3a0fca99e83c79aade))
* note ci checks use the runner's git ([d9c4b7c](https://github.com/corekraft/kore/commit/d9c4b7c073000d6f50721cd2487cef72b3602eb4))
* note the 32-character herdr agent name limit ([12e52d8](https://github.com/corekraft/kore/commit/12e52d86f8738222664393b60e7e2e8f34a61b7e))
* plan cohesive domain classes ([6442af6](https://github.com/corekraft/kore/commit/6442af6a6d70062e2ad2a6a4d46388706981e595))
* plan the audit follow-up work ([2381bf1](https://github.com/corekraft/kore/commit/2381bf1077a030011bdcf06a4abf63045d43421b))
* point the next step at clusterimagepolicy enforcement ([60a695a](https://github.com/corekraft/kore/commit/60a695a8032d0ab7682b06770ebd2d5b97f99da8))
* point the step 7 handoff at the live admission check and v0.1.0 ([f4832f0](https://github.com/corekraft/kore/commit/f4832f060ddb0b53fa057b61260395e1eaf83a94))
* point the step 7 handoff at the live admission check and v0.1.0 ([906b680](https://github.com/corekraft/kore/commit/906b6809e1f22499d6acdb0f22f61aefed08d97f))
* re-verify adrs 0003 and 0008 to 0011 against the refining decisions ([0723d82](https://github.com/corekraft/kore/commit/0723d8269477f7acab654fffa1f566138eeae785))
* re-verify adrs 0005 to 0007 and plan 1, noting the local signing key exception ([e0bd42c](https://github.com/corekraft/kore/commit/e0bd42ceebf76b3527479f5a0b7027460a2a392a))
* re-verify stale decisions and plans against the 2026-11-08 changes ([e756e9c](https://github.com/corekraft/kore/commit/e756e9c4c476d00142cf1d6f1dfb9fd09d4c0bc8))
* record agent primitives results and close the plan ([d94d43f](https://github.com/corekraft/kore/commit/d94d43fa94313db1db196601cdc66b4f7a57979b))
* record exact release tag identities for the signing authority ([5e35126](https://github.com/corekraft/kore/commit/5e35126966be70793c33d70d2c1ecbcfb0d2174f))
* record portability rendering and render redaction decision ([de1548f](https://github.com/corekraft/kore/commit/de1548f5ffdd451109ac20efafff841a169d0d88))
* record the bootstrap, signing, sops, and export decisions ([8e71825](https://github.com/corekraft/kore/commit/8e71825a3d78bc3c184675155f790597d842824d))
* record the ci failing-branch probe ([1f254cd](https://github.com/corekraft/kore/commit/1f254cd479c49751e6572f902380f999be2be22e))
* record the destroy guard and lock recovery fixes ([04f4633](https://github.com/corekraft/kore/commit/04f463327fae95cfaf0a9cd1a0dfceced6affe2b))
* record the first ci run on the pull request ([77bbd5f](https://github.com/corekraft/kore/commit/77bbd5f22a928a4ccd03de13298acb0950e4a991))
* record the fresh-profile live bootstrap evidence ([db6f726](https://github.com/corekraft/kore/commit/db6f726fa0221ac18a7a97ad6cb37d07f08477af))
* record the journal test pollution fix ([5a272da](https://github.com/corekraft/kore/commit/5a272dab7cb87c5b54da31a5ac1bba84dc317066))
* record the live export, purge, and restore round trip ([5a075bd](https://github.com/corekraft/kore/commit/5a075bde80df03cb240fea4f49b38dde03319226))
* record the local signing key fix ([3b5a3e1](https://github.com/corekraft/kore/commit/3b5a3e18a2707143e8a72065d7dd66bf940cfa7c))
* record the parallel offline implementation in the plan ([fbb7ddf](https://github.com/corekraft/kore/commit/fbb7ddfe8217dafe2e6e115e3e06a5cecfd4a752))
* record the plan 6 review fixes ([ebed771](https://github.com/corekraft/kore/commit/ebed771aac4bae67a02fd67b83f6e23c265bb097))
* record the platform upgrades and sigstore policy controller ([1c9acd7](https://github.com/corekraft/kore/commit/1c9acd731c206d3419a6db69911785beeeebccfa))
* record the restore schema defect and the converged rerun ([fd4fde3](https://github.com/corekraft/kore/commit/fd4fde3a47f29ea52b32b82e89f44401ae1e6613))
* record the review fixes and the next live check ([a087ebb](https://github.com/corekraft/kore/commit/a087ebb1dc35a6ee5443ca192c627f0efe762923))
* record the second fresh-profile live bootstrap and stop/resume evidence ([b551574](https://github.com/corekraft/kore/commit/b55157454e33ee42768a3fc5a63a9e973f17c000))
* record the second parallel offline implementation ([4e48e86](https://github.com/corekraft/kore/commit/4e48e8625e295bc0559031d42eb0d668319d2060))
* record the second retrospective ([f62e67a](https://github.com/corekraft/kore/commit/f62e67a2a579180b78b8d3fab2e3bea2fab7f10f))
* record the third fresh-profile live bootstrap evidence ([4cb4955](https://github.com/corekraft/kore/commit/4cb4955ff8dfdb147426b20471d63dcd1cb728d8))
* record the toolchain upgrade ([1d34fbc](https://github.com/corekraft/kore/commit/1d34fbc38294d2a8c017f76188c900a5483cb78e))
* record third skill eval and close harness exit criteria ([8564e32](https://github.com/corekraft/kore/commit/8564e3201e824359def276a84f8d7fe839b07ec5))
* renumber the parallel adrs and run promtool in ci ([c7f75ca](https://github.com/corekraft/kore/commit/c7f75ca95a645576dca037e2bbc8a5ceab62cafc))
