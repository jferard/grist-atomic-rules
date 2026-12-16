/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import {RulesAtomizer} from "../src/grist-atomic-rules";
import {
    ACLRule,
    andNodeType,
    AtomicRule,
    isLeaf,
    Leaf,
    NaryNode,
    OneColResource,
    orNodeType,
    Permission,
    RawNode,
    Resource
} from "../src/garules-common";

describe("RulesAtomizer", () => {
    it("Atomizes a rule", () => {
        const node1 = new NaryNode(andNodeType, [
            {
                value: "user.Email == rec.Email",
                objDeps: new Set(["user", "rec"]),
                node: RawNode.of("Eq", [
                    RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Email"]),
                    RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "Email"]),
                ])
            }, {
                value: "rec.N < 10",
                objDeps: new Set(["rec"]),
                node: RawNode.of("Lt", [
                    RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "N"]),
                    RawNode.of("Const", [10]),
                ])
            }, {
                value: "rec.N >= 0",
                objDeps: new Set(["rec"]),
                node: RawNode.of("GtE", [
                    RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "N"]),
                    RawNode.of("Const", [0]),
                ])
            },
        ]);

        const leaf1 = {
            value: "user.Team.Service == rec.Service",
            objDeps: new Set(["user", "rec"]),
            node: RawNode.of("Eq", [
                RawNode.of("Attr", [RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Team"]), "Service"]),
                RawNode.of("Attr", [RawNode.of("Name", ["rec"]), "Service"]),
            ])
        };

        const leaf2 = {
            value: "user.Team.Role == \"ok\"",
            objDeps: new Set(["user"]),
            node: RawNode.of("Eq", [
                RawNode.of("Attr", [RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Team"]), "Role"]),
                RawNode.of("Const", ["ok"]),
            ])
        };

        const node = new NaryNode(orNodeType, [node1, leaf1, leaf2]);

        const rule = new ACLRule(
            new Resource("table", ["col1", "col2"]),
            node,
            new Set([Permission.of("C", true), Permission.of("D", false)]),
            "memo", 1,
            "user.Email == rec.Email and rec.N < 10 and rec.N >= 0 or user.Team.Service == rec.Service or user.Team.Role == \"ok\"");

        const atomizer = new RulesAtomizer();
        const atomicRules = atomizer.atomizeRule(rule);

        expect(node1.children.map(c => isLeaf(c))).toBeTruthy();
        expect(atomicRules).toEqual([
            new AtomicRule([], Permission.of("C", true), new OneColResource("table", "col1"), node1.children as Leaf[], "memo", 1, rule),
            new AtomicRule([], Permission.of("D", false), new OneColResource("table", "col1"), node1.children as Leaf[], "memo", 1, rule),
            new AtomicRule([], Permission.of("C", true), new OneColResource("table", "col2"), node1.children as Leaf[], "memo", 1, rule),
            new AtomicRule([], Permission.of("D", false), new OneColResource("table", "col2"), node1.children as Leaf[], "memo", 1, rule),
            new AtomicRule([], Permission.of("C", true), new OneColResource("table", "col1"), [leaf1], "memo", 1, rule),
            new AtomicRule([], Permission.of("D", false), new OneColResource("table", "col1"), [leaf1], "memo", 1, rule),
            new AtomicRule([], Permission.of("C", true), new OneColResource("table", "col2"), [leaf1], "memo", 1, rule),
            new AtomicRule([], Permission.of("D", false), new OneColResource("table", "col2"), [leaf1], "memo", 1, rule),
            new AtomicRule([leaf2], Permission.of("C", true), new OneColResource("table", "col1"), [], "memo", 1, rule),
            new AtomicRule([leaf2], Permission.of("D", false), new OneColResource("table", "col1"), [], "memo", 1, rule),
            new AtomicRule([leaf2], Permission.of("C", true), new OneColResource("table", "col2"), [], "memo", 1, rule),
            new AtomicRule([leaf2], Permission.of("D", false), new OneColResource("table", "col2"), [], "memo", 1, rule),
        ])
    });
});
