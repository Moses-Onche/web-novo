# Vendored nsDeploy runtime files

- Source: https://github.com/cognizant-ai-lab/nsdeploy, folder `nsdeploy/runtime`
- Commit: `58e5f31f1ab279c918cc091f394a479c7703526c` (17 December 2026)
- Licence: Apache License 2.0, in `LICENSE.txt`

The files are unmodified. `npm test` checks them against `SHA256SUMS`, so put local changes in
`site/`, not here. Only the files that `engine.js` imports statically are included. nsDeploy's own
page (`ui.js`), its LangChain bundle and its coded-tool worker are left out.
