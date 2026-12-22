---
title: State Machine Addiction-Oriented Programming (SMAOP)
date: 2026-12-22 12:00:00 -0300
categories: [LLM, Software Engineering]
tags: [state machines, formal verification, coding agents, software testing]
---

I've had a year-long obsession with verification and state machines. To be completely honest, I can stop any time I want, trust me. It all started with BDD (Behavior Driven Development) and Lauren Tan's Pstack skills. They have an insane depth of concepts condensed into workflows that encode techniques in an optimal way to improve code quality using formal verification and user behavior mapping.

Some of you may know about this skill and the increasing interest in those techniques across the community and it's not random. Before LLMs, only real programming wizards were able to write them reliably. It takes an insane level of understanding to write this kind of mathematical representation of programs to validate them logically, but now we have models that are good enough to at least play with it and try to optimize overall code quality output. Languages like Bend2, TLA+, Lean 4 or Agda, while serving different purposes, let us formally specify or prove properties of programs.

We are moving to a place where humans will not be involved in either code writing or code review. Agents are becoming the proxy between ideas and implementation, so how can we trust that they are following good engineering principles and not creating a huge maintenance mess?

Here's some of the stuff I've been doing lately to try to build that trust in LLM-generated code. I've been experimenting with these concepts on real features in a system that I'm developing.

## Splitting judgment from determinism

One of the main problems when using LLMs to code is not drawing the right distinction between what requires an LLM's judgment and what doesn't. Suppose we have a simple problem X. Naively, we can split X into a few steps: understand what causes X, understand the subspace that involves X, explore implementations to solve X, test the implementation candidate and, if approved, ship it. Otherwise, check what failed and explore a new implementation candidate. This approach is sound, but what can we do here to separate what actually needs an LLM from what doesn't? A model is perfectly capable of doing all that, which opens the door to nondeterministic behaviors across the implementation that would make it pretty hard to trust the final result. Here is where we start applying some concepts of state machines. 

### Understanding the cause

We can start investigating the cause by reproducing failure X and using [trace-based model discovery][mining] to see what happened. But how can we represent complex systems and sometimes discrete systems by just executing them to reproduce a failure?

The thing is, we move to an abstraction level that enables us to think in terms of [invariants, state machines and transitions][lamport]. That way we can extract the observed behavior and compare it to the intended one. **A mechanism can look internally consistent when considered independently and still violate a promised behavior**. By analyzing behaviors, one can exhaustively examine a bounded set of executions of one behavior against its promise without actually constructing the entire behavioral space. That way we can reason structurally.

 You can think of this as an abstraction function:

 α : S<sub>c</sub> → S<sub>a</sub>

 Where:

 - S<sub>c</sub> is the concrete state space of the program and its relevant
   environment.
 - S<sub>a</sub> is the abstract state space selected for observation.
 - α determines which concrete distinctions survive abstraction.

 The state machine therefore describes a composition of the system under test and its modeled environment.

### Why understand the state subspace?

As observed in [Harel's statecharts paper][statecharts], representing states visually is a difficult task and that's no different from actually computing all of them to observe a single behavior. So, why not factor the machine representation into regions? A configuration can be a collection of independently named dimensions.

The Cartesian product of the regional state spaces gives us all combinations of regional states, though not all of them need to be reachable:

S = S₁ × S₂ × … × Sₙ

Looking at it, it's obvious that for a complex enough system it will be a huge value. So how do we find the subspace of a problem (X, for example) using the definition of configurations?

We can project the configurations before and after each step onto the relevant regions. That way an execution becomes a trace of transitions, each with an identity derived from its canonical representation. To put it simply, the check defines what we observe in an execution so we can trace it in a common interpretation of states and how one state reaches the other. 

A concrete configuration can store more information about an event than the operational logs alone:

![Projecting onto the operation alone maps both a completed operation with a timed-out caller and one with a received response to done.](/assets/img/posts/state-projection.svg)

This helps us understand how a system behaves without spending too much on compute, but it doesn't necessarily mean that we can trace all the events relevant to a behavior. A request times out. Did the operation finish or not? Well, according to the server it did. But how would I know from the server logs alone if the caller actually received the response?

By having different channels of observation, we can maximize the capacity of catching this kind of mismatch.

### How do we discover this subspace?

Now that we have a way to define transitions and states, we can discover a machine by accumulating information across executions. If we observe paths 1, 2 and 3, we can get something like this:

![Traces 1 and 2 share A to B, then branch to C and D. Only trace 3 goes from D to E.](/assets/img/posts/state-traces.svg)

That doesn't mean we observed the whole path from A through B and D to E.

Of course, it is not an authoritative representation of all possible states. It's only a draft. I haven't run experiments with [active automata learning][angluin] yet to find out the tradeoffs compared to just accumulating observed transitions. But for now, accumulating observations across a lot of executions helps a lot with subspace discovery. This accumulation should also account for unknown states and not silently drop them. What if we observed only two states when there were actually more?

![The execution passes through A, B, C and D. Only A and D are mapped.](/assets/img/posts/state-gap.svg)

If we couldn't map B and C, that's a gap in our observations, not evidence of a direct transition from A to D. That uncertainty should not be dropped.

After the draft is reviewed and accepted as a reference (it looks like a small step, but it isn't), we can use it to explore solution candidates. 

## Comparing candidate executions against the reference machine

After defining a reference machine, we can add a summarization system to enable us to quickly compare the reference with a candidate. That way agents can get a small amount of context from the deterministic system with useful information for judgment, especially when behavioral drift happens.

![The reference goes from B to C and the candidate from B to D.](/assets/img/posts/state-drift.svg)

Does that mean that the behavior is now wrong? Can it be a previously unobserved behavior? A regression? Who knows? Drift alone doesn't tell us that, so I'm using LLM judgment here. The thing is, how do we present the information in a way that judgment calls can be made with confidence?

And here is the frontier problem I'm facing: **[vacuous satisfaction][vacuity]** is a real problem. If I check that every transition out of B leads to C, but none of my executions ever reach B, the implication holds vacuously on those executions. And there's another problem, **it's entirely possible to satisfy the specification and still fail because the specification itself is wrong**. And what if the LLM itself is defining what a correct system should look like? So how do we deterministically maximize the chances of not making this mistake? Here are some of the things I did that improve it (sadly, they don't fix it):

Since a behavioral property can fail without the machine analysis identifying a coverage gap, we can split the questions:

- **Behavioral assertion:** Did the examined behavior satisfy the specified property?
- **State machine discovery:** What abstract behavioral structure have we discovered?
- **Coverage:** Which parts of the reference have we exercised?
- **Drift detection:** What did we observe that the accepted reference doesn't describe?
- **Replay:** Can we reproduce a particular failure and challenge a correction?

## Replaying an observed case

Since we can create an abstract machine from observed executions, why not expand that to let the judgment agent quickly test a candidate against a problem it found?

Suppose we have that bug X and a solution candidate Y. If the check supports replay and we retained the concrete case that exposed X, we can run it against the original implementation and then against Y.

We're replaying the same case, not necessarily following the same execution path.

But replaying the counterexample successfully doesn't establish that the candidate hasn't introduced a different problem somewhere else.

## What the agentic system with the behavioral structure looks like

![The agent proposes a hypothesis and implements it. The behavioral infrastructure executes, observes and compares, returning concrete evidence to the agent.](/assets/img/posts/state-evidence.svg)


The thing is that the agent can return a result and explain why it works, but that explanation doesn't count as a passed check. For that, it needs evidence from the deterministic infrastructure layer.

## What comes next?

The main and hardest problem is guiding the agent to find the right experiments to perform under its engineering hypothesis, and that's where I am now. Maybe if I find something about it I'll write another post on this theme.

## References

- **Trace-based discovery.** Wil van der Aalst, [*Process Mining: Data Science in Action*][mining] (2016), chapter 6, “Process Discovery: An Introduction”.
- **States, transitions and invariants.** Leslie Lamport, [*Specifying Systems*][lamport] (2002), especially chapters 2 and 3.
- **Regions and concurrency.** David Harel, [*Statecharts: A Visual Formalism for Complex Systems*][statecharts] (1987).
- **Active automata learning.** Dana Angluin, [*Learning Regular Sets from Queries and Counterexamples*][angluin] (1987). This is the one about learning by asking questions rather than just accumulating traces.
- **Vacuous satisfaction.** Orna Kupferman and Moshe Y. Vardi, [*Vacuity Detection in Temporal Model Checking*][vacuity] (2003).

[mining]: https://doi.org/10.1007/978-3-662-49851-4_6
[lamport]: https://lamport.azurewebsites.net/tla/book-02-08-08.pdf
[statecharts]: https://doi.org/10.1016/0167-6423%2887%2990035-9
[angluin]: https://doi.org/10.1016/0890-5401%2887%2990052-6
[vacuity]: https://doi.org/10.1007/s100090100062
