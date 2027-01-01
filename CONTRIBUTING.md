# Contributing

Bug reports, ideas and pull requests are welcome.

- **Bugs:** open an issue with what you did, what happened, and your browser or server setup.
- **Ideas:** check the [roadmap](ROADMAP.md) first, then open an issue before writing a lot of code.
- **Security problems:** not in an issue, please. See [SECURITY.md](SECURITY.md).

## Working on the code

You need Node 22+ and pnpm. The [README](README.md#development) has the commands to start it. `pnpm demo` gives you a copy full of example data.

Before you open a pull request:

```bash
pnpm test
pnpm typecheck
```

Add a test when you fix a bug or add a feature, and sign off your commits (`git commit -s`) under the [Developer Certificate of Origin](https://developercertificate.org/). Your contribution is published under the licence of the folder it's in.
