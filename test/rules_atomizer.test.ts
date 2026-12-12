/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import {
    ACLRule,
    AtomicRule,
    NaryNode,
    OneColResource,
    Permission,
    RawNode,
    Resource,
    RulesAtomizer
} from "../src/grist-atomic-rules";

describe("RulesAtomizer", () => {
    it("Atomizes a rule", () => {
        const node1 = new NaryNode("And", [
            {
                value: "user.Email == rec.Email",
                objDeps: new Set(["user", "rec"]),
                node: new RawNode("Eq", [
                    new RawNode("Attr", [new RawNode("Name", ["user"]), "Email"]),
                    new RawNode("Attr", [new RawNode("Name", ["rec"]), "Email"]),
                ])
            }, {
                value: "rec.N < 10",
                objDeps: new Set(["rec"]),
                node: new RawNode("Lt", [
                    new RawNode("Attr", [new RawNode("Name", ["rec"]), "N"]),
                    new RawNode("Const", [10]),
                ])
            }, {
                value: "rec.N >= 0",
                objDeps: new Set(["rec"]),
                node: new RawNode("GtE", [
                    new RawNode("Attr", [new RawNode("Name", ["rec"]), "N"]),
                    new RawNode("Const", [0]),
                ])
            },
        ]);

        const leaf1 = {
            value: "user.Team.Service == rec.Service",
            objDeps: new Set(["user", "rec"]),
            node: new RawNode("Eq", [
                new RawNode("Attr", [new RawNode("Attr", [new RawNode("Name", ["user"]), "Team"]), "Service"]),
                new RawNode("Attr", [new RawNode("Name", ["rec"]), "Service"]),
            ])
        };

        const leaf2 = {
            value: "user.Team.Role == \"ok\"",
            objDeps: new Set(["user"]),
            node: new RawNode("Eq", [
                new RawNode("Attr", [new RawNode("Attr", [new RawNode("Name", ["user"]), "Team"]), "Role"]),
                new RawNode("Const", ["ok"]),
            ])
        };

        const node = new NaryNode("Or", [node1, leaf1, leaf2]);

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
                node1,
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col1"),
                node1,
                Permission.of("D", false),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                node1,
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                node1,
                Permission.of("D", false),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col1"),
                leaf1,
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col1"),
                leaf1,
                Permission.of("D", false),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                leaf1,
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                leaf1,
                Permission.of("D", false),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col1"),
                leaf2,
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col1"),
                leaf2,
                Permission.of("D", false),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                leaf2,
                Permission.of("C", true),
                "memo",
                1
            ),
            new AtomicRule(
                new OneColResource("table", "col2"),
                leaf2,
                Permission.of("D", false),
                "memo",
                1
            ),
        ])
    });
});
