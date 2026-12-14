# Third-party code and data

Code ported or adapted from another project, and data copied from one, is listed here with its source and licence. A
file that holds ported code also names its origin in a header comment. Dependencies installed through npm or cargo are
not listed: their licences travel with the lockfiles.

Add one row per origin at the end of the table; never reorder or edit another row.

| Component                                                              | Source                                                                                    | Licence | Where it is used                                                                   |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------- |
| Masternode readiness checks, payout rule and Platform rewards sections | [dash-nodes](https://github.com/PastaPastaPasta/dash-nodes) masternode page               | MIT     | `features/network/mn/` (`ReadinessCard.tsx`, `mn-info.ts`, `RewardsCard.tsx`)      |
| Network census figures and Core 24 activation tracker                  | [dash-nodes](https://github.com/PastaPastaPasta/dash-nodes) overview page                 | MIT     | `features/network/nodes/`, `features/network/v24/`                                 |
| SQL parser, result export, SDK example and saved queries               | native-platform-explorer `sql-parser.ts`, `query-workspace.ts`                            | MIT     | `features/tools/query/` (`sql-parser.ts`, `query-workspace.ts`)                    |
| GroveDB proof tree reader and well-known key names                     | native-platform-explorer `parse-proof-tree.ts`, `grovedb-schema.ts`                       | MIT     | `features/tools/decoders/` (`parse-proof-tree.ts`, `grovedb-schema.ts`)            |
| GroveDB proof parser (wasm and glue; see its `BUILD.md`)               | native-platform-explorer `src/lib/grovedb-proof-parser`                                   | MIT     | `features/tools/decoders/grovedb-parser/`, loaded by `grove-proof.ts`              |
| Dash D logo artwork                                                    | [dashpay/dash](https://github.com/dashpay/dash) `share/pixmaps/dash-hicolor-scalable.svg` | MIT     | `public/favicon.*`, `public/apple-touch-icon.png`, `shell/icons.tsx` (`RadarMark`) |

## Dash Core licence

The Dash D artwork above is copied under this notice, from dashpay/dash `COPYING`:

```text
The MIT License (MIT)

Copyright (c) 2009-2026 The Bitcoin Core developers
Copyright (c) 2009-2026 Bitcoin Developers
Copyright (c) 2014-2026 The Dash Core developers

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
