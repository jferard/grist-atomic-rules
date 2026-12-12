/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import {
    ACLRule,
    AtomicRule,
    Litteral,
    NaryNode,
    OneColResource,
    Permission,
    Resource,
    RulesAtomizer
} from "../src/grist-atomic-rules";

describe("RulesAtomizer", () => {
    it("Atomizes a rule", () => {
        const node = new NaryNode("Or", [
            new NaryNode("And", [
                    {value: "user.Email == rec.Email", objDeps: new Set(["user", "rec"])},
                    {value: "rec.N < 10", objDeps: new Set(["rec"])},
                    {value: "rec.N >= 0", objDeps: new Set(["rec"])},
            ]),
            {value: "user.Team.Service == rec.Service", objDeps: new Set(["user", "rec"])} as Litteral,
            {value: "user.Team.Role == \"ok\"", objDeps: new Set(["user"])} as Litteral,
        ]);

        const rule = new ACLRule(
            new Resource("table", ["col1", "col2"]),
            node,
            new Set([Permission.of("C", true), Permission.of("D", false)]),
            "memo",
            1,
        );

        const atomizer = new RulesAtomizer();
        const atomicRules = atomizer.atomizeRule(rule);
        expect(atomicRules).toEqual([
            new AtomicRule(
                new OneColResource("table", "col1"),
                new NaryNode("And", [
                    {value: "user.Email == rec.Email", objDeps: new Set(["user", "rec"])},
                    {value: "rec.N < 10", objDeps: new Set(["rec"])},
                    {value: "rec.N >= 0", objDeps: new Set(["rec"])},
                ]),
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col1"),
                new NaryNode("And", [
                    {value: "user.Email == rec.Email", objDeps: new Set(["user", "rec"])},
                    {value: "rec.N < 10", objDeps: new Set(["rec"])},
                    {value: "rec.N >= 0", objDeps: new Set(["rec"])},
                ]),
                Permission.of("D", false),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                new NaryNode("And", [
                    {value: "user.Email == rec.Email", objDeps: new Set(["user", "rec"])},
                    {value: "rec.N < 10", objDeps: new Set(["rec"])},
                    {value: "rec.N >= 0", objDeps: new Set(["rec"])},
                ]),
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                new NaryNode("And", [
                    {value: "user.Email == rec.Email", objDeps: new Set(["user", "rec"])},
                    {value: "rec.N < 10", objDeps: new Set(["rec"])},
                    {value: "rec.N >= 0", objDeps: new Set(["rec"])},
                ]),
                Permission.of("D", false),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col1"),
                {value: "user.Team.Service == rec.Service", objDeps: new Set(["user", "rec"])} as Litteral,
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col1"),
                {value: "user.Team.Service == rec.Service", objDeps: new Set(["user", "rec"])} as Litteral,
                Permission.of("D", false),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                {value: "user.Team.Service == rec.Service", objDeps: new Set(["user", "rec"])} as Litteral,
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                {value: "user.Team.Service == rec.Service", objDeps: new Set(["user", "rec"])} as Litteral,
                Permission.of("D", false),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col1"),
                {value: "user.Team.Role == \"ok\"", objDeps: new Set(["user"])} as Litteral,
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col1"),
                {value: "user.Team.Role == \"ok\"", objDeps: new Set(["user"])} as Litteral,
                Permission.of("D", false),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                {value: "user.Team.Role == \"ok\"", objDeps: new Set(["user"])} as Litteral,
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                {value: "user.Team.Role == \"ok\"", objDeps: new Set(["user"])} as Litteral,
                Permission.of("D", false),
                "memo",
                1
            ),
        ])
    });
});
