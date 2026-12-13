# FixRelay results 20261213-final

| Mode | Tokens total | Tokens / ticket | Repeat-ticket tokens | Work steps / ticket | Repeat-ticket work steps | Meko calls / ticket | Human escalations | Human minutes | Handling time (modeled, min) | Reused fixes (cross-agent) | Accuracy |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| no-memory | 128,116 | 3559 | 3592 | 3.7 | 3.7 | 0 | 12 | 292 | 295.7 | 0 (0) | 100% |
| silo | 108,745 | 3021 | 2772 | 3.8 | 3.6 | 0 | 7 | 182 | 186 | 10 (0) | 100% |
| meko | 34,191 | 950 | 766 | 2.7 | 2 | 6.1 | 3 | 76 | 79.3 | 26 (22) | 100% |

| no-memory | First-time (n=10) | Repeat (n=26) |
|---|---:|---:|
| Tokens / ticket | 3473 | 3592 |
| Work steps / ticket | 3.7 | 3.7 |
| Modeled minutes / ticket | 7.7 | 8.4 |

| silo | First-time (n=10) | Repeat (n=26) |
|---|---:|---:|
| Tokens / ticket | 3668 | 2772 |
| Work steps / ticket | 4.4 | 3.6 |
| Modeled minutes / ticket | 7.7 | 4.2 |

| meko | First-time (n=10) | Repeat (n=26) |
|---|---:|---:|
| Tokens / ticket | 1427 | 766 |
| Work steps / ticket | 4.6 | 2 |
| Modeled minutes / ticket | 7.7 | 0.1 |
