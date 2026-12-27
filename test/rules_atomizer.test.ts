/// <reference path="../src/grist.d.ts" />
import {expect} from 'earl';
import {NodeHelper, RulesAtomizer} from "../src/grist-atomic-rules";
import {
    ACLRule,
    andNodeType,
    AtomicRule,
    isLeaf,
    Leaf,
    NaryNode,
    OneColResource,
    orNodeType,
    Permission, rawAttr, rawConst,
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
                    rawAttr("user", "Email"),
                    rawAttr("rec", "Email"),
                ])
            }, {
                value: "rec.N < 10",
                objDeps: new Set(["rec"]),
                node: RawNode.of("Lt", [
                    rawAttr("rec", "N"),
                    rawConst(10),
                ])
            }, {
                value: "rec.N >= 0",
                objDeps: new Set(["rec"]),
                node: RawNode.of("GtE", [
                    rawAttr("rec", "N"),
                    rawConst(0),
                ])
            },
        ]);

        const leaf1 = {
            value: "user.Team.Service == rec.Service",
            objDeps: new Set(["user", "rec"]),
            node: RawNode.of("Eq", [
                rawAttr("user", "Team", "Service"),
                rawAttr("rec", "Service"),
            ])
        };

        const leaf2 = {
            value: "user.Team.Role == \"ok\"",
            objDeps: new Set(["user"]),
            node: RawNode.of("Eq", [
                rawAttr("user", "Team", "Role"),
                rawConst("ok"),
            ])
        };

        const node = new NaryNode(orNodeType, [node1, leaf1, leaf2]);

        const rule = new ACLRule(new Resource("table", ["col1", "col2"]), node, new Set([Permission.of("C", true), Permission.of("D", false)]), "memo", 1, "user.Email == rec.Email and rec.N < 10 and rec.N >= 0 or user.Team.Service == rec.Service or user.Team.Role == \"ok\"");

        const atomizer = new RulesAtomizer();
        const atomicRules = atomizer.atomizeRule(rule);

        expect(node1.children.map(c => isLeaf(c))).toBeTruthy();
        expect(atomicRules).toEqual([
            new AtomicRule([], Permission.of("C", true), new OneColResource("table", "col1"), node1.children as Leaf[], rule),
            new AtomicRule([], Permission.of("D", false), new OneColResource("table", "col1"), node1.children as Leaf[], rule),
            new AtomicRule([], Permission.of("C", true), new OneColResource("table", "col2"), node1.children as Leaf[], rule),
            new AtomicRule([], Permission.of("D", false), new OneColResource("table", "col2"), node1.children as Leaf[], rule),
            new AtomicRule([], Permission.of("C", true), new OneColResource("table", "col1"), [leaf1], rule),
            new AtomicRule([], Permission.of("D", false), new OneColResource("table", "col1"), [leaf1], rule),
            new AtomicRule([], Permission.of("C", true), new OneColResource("table", "col2"), [leaf1], rule),
            new AtomicRule([], Permission.of("D", false), new OneColResource("table", "col2"), [leaf1], rule),
            new AtomicRule([leaf2], Permission.of("C", true), new OneColResource("table", "col1"), [], rule),
            new AtomicRule([leaf2], Permission.of("D", false), new OneColResource("table", "col1"), [], rule),
            new AtomicRule([leaf2], Permission.of("C", true), new OneColResource("table", "col2"), [], rule),
            new AtomicRule([leaf2], Permission.of("D", false), new OneColResource("table", "col2"), [], rule),
        ])
    });

    it("covers NodeHelper with user leaf and empty leaf (lines 526-530)", () => {
        const helper = new NodeHelper();
        const userLeaf: Leaf = { value: "user.Email == 'a'", objDeps: new Set(["user"]), node: rawConst("a") };
        const emptyLeaf: Leaf = { value: "", objDeps: new Set(), node: rawConst("") };

        expect(helper.findUsersAndRecs(userLeaf)).toEqual({ users: [userLeaf], recs: [] });
        expect(helper.findUsersAndRecs(emptyLeaf)).toEqual({ users: [], recs: [] });
    });});
