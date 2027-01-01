import {expect} from "earl";
import {andNodeType, orNodeType, rawAttr, rawConst, rawName, RawNode} from "../../src/garules-common";
import {NodeOptimizer} from "../../src/garules-formula";

describe("NodeOptimizer: errors", () => {
    const optimizer = new NodeOptimizer();

    it("Checks JSON primitives inside Or", () => {
        const node = RawNode.ofCode("Or", [true, false]);
        expect(() => optimizer.optimizeNode(node)).toThrow();
    });

    it("Checks JSON primitives inside And", () => {
        const node = RawNode.ofCode("And", [true, false]);
        expect(() => optimizer.optimizeNode(node)).toThrow();
    });

    it("Checks JSON primitives inside Not", () => {
        const node = RawNode.ofCode("Not", [true]);
        expect(() => optimizer.optimizeNode(node)).toThrow();
    });

    it("Checks JSON primitives inside In", () => {
        const node = RawNode.ofCode("In", ["ab", "abc"]);
        expect(() => optimizer.optimizeNode(node)).toThrow();
    });

    it("Checks JSON primitives inside Attr", () => {
        const node = RawNode.ofCode("Attr", ["rawString", "length"]);
        expect(() => optimizer.optimizeNode(node)).toThrow();
    });
});


describe("NodeOptimizer: basics", () => {
    const optimizer = new NodeOptimizer();

    it("Optimizes not eq", () => {
        const aNode = rawName("a");
        const bNode = rawName("b");
        const node = RawNode.ofCode("Not", [RawNode.ofCode("Eq", [aNode, bNode])]);

        expect(optimizer.optimizeNode(node)).toEqual(RawNode.ofCode("NotEq", [aNode, bNode]));
    });

    it("Applies De Morgan's laws (and)", () => {
        // not(a and b) -> not a or not b
        const aNode = rawName("a");
        const bNode = rawName("b");
        const notAnd = RawNode.ofCode("Not", [
            RawNode.ofCode("And", [aNode, bNode])
        ]);
        expect(optimizer.optimizeNode(notAnd)).toEqual(RawNode.logicalNary(orNodeType, [
            RawNode.ofCode("Not", [aNode]),
            RawNode.ofCode("Not", [bNode])
        ]));
    });

    it("Applies De Morgan's laws (or)", () => {
        const aNode = rawName("a");
        const bNode = rawName("b");

        // not(a and b) -> not a or not b
        const notOr = RawNode.ofCode("Not", [
            RawNode.ofCode("Or", [aNode, bNode])
        ]);
        expect(optimizer.optimizeNode(notOr)).toEqual(RawNode.logicalNary(andNodeType, [
            RawNode.ofCode("Not", [aNode]),
            RawNode.ofCode("Not", [bNode])
        ]));
    });
});

describe("NodeOptimizer: in lists", () => {
    const optimizer = new NodeOptimizer();

    it("Expands In", () => {
        const xNode = rawName("x");
        const inList = RawNode.ofCode("In", [
            xNode,
            RawNode.ofCode("List", [rawConst(1), rawConst(2)])
        ]);

        expect(optimizer.optimizeNode(inList)).toEqual(RawNode.logicalNary(orNodeType, [
            RawNode.ofCode("Eq", [xNode, rawConst(1)]),
            RawNode.ofCode("Eq", [xNode, rawConst(2)])
        ]));
    });

    it("Expands NotIn", () => {
        const xNode = rawName("x");
        const inList = RawNode.ofCode("NotIn", [
            xNode,
            RawNode.ofCode("List", [rawConst(1), rawConst(2)])
        ]);

        expect(optimizer.optimizeNode(inList)).toEqual(RawNode.logicalNary(andNodeType, [
            RawNode.ofCode("NotEq", [xNode, rawConst(1)]),
            RawNode.ofCode("NotEq", [xNode, rawConst(2)])
        ]));
    });

    it("Reduces a one element List (In)", () => {
        const xNode = rawName("x");
        const xConst = rawConst(1);
        const singleIn = RawNode.ofCode("In", [
            xNode,
            RawNode.ofCode("List", [xConst])
        ]);
        expect(optimizer.optimizeNode(singleIn)).toEqual(
            RawNode.ofCode("Eq", [xNode, xConst])
        );
    });

    it("Reduces a one element List (NotIn)", () => {
        const xNode = rawName("x");
        const xAttr = rawAttr("user", "roles");
        const singleNotIn = RawNode.ofCode("NotIn", [
            xNode, RawNode.ofCode("List", [xAttr])
        ]);
        expect(optimizer.optimizeNode(singleNotIn)).toEqual(
            RawNode.ofCode("NotEq", [xNode, xAttr])
        );
    });

    it("translates Not(In) with a single-element list into NotEq (!=)", () => {
        const xAttr = rawAttr("rec", "Status");
        const xConst = rawConst("Draft");

        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("In", [xAttr, RawNode.ofCode("List", [xConst])]),
        ]);

        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(RawNode.ofCode("NotEq", [xAttr, xConst]));
    });

    it("translates Not(In) with a non-list container into 'not in'", () => {
        const xAttr1 = rawAttr("user", "Email");
        const xAttr2 = rawAttr("rec", "AllowedEmails");

        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("In", [xAttr1, xAttr2]),
        ]);

        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(RawNode.ofCode("NotIn",
            [xAttr1, xAttr2]));
    });

    it("Translates Not(NotIn) into In (and expands list)", () => {
        const xAttr = rawAttr("user", "Email");
        const xConst1 = rawConst("a@b.com");
        const xConst2 = rawConst("c@d.com");

        const listNode = RawNode.ofCode("List", [xConst1, xConst2]);
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("NotIn", [xAttr, listNode]),
        ]);

        expect(optimizer.optimizeNode(node)).toEqual(
            RawNode.logicalNary(orNodeType, [
                RawNode.ofCode("Eq", [xAttr, xConst1]),
                RawNode.ofCode("Eq", [xAttr, xConst2]),
            ])
        );
    });
});

describe("NodeOptimizer: Not comparison inversions", () => {
    const optimizer = new NodeOptimizer();

    const xAttr = rawAttr("rec", "A");
    const xConst = rawConst(1);

    it("translates Not(LtE) into Gt (>)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("LtE", [xAttr, xConst]),
        ]);

        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(
            RawNode.ofCode("Gt", [xAttr, xConst])
        );
    });

    it("translates Not(GtE) into Lt (<)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("GtE", [xAttr, xConst]),
        ]);

        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(
            RawNode.ofCode("Lt", [xAttr, xConst])
        );
    });

    it("translates Not(Gt) into LtE (<=)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("Gt", [xAttr, xConst]),
        ]);

        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(
            RawNode.ofCode("LtE", [xAttr, xConst])
        );
    });

    it("Translates Not Eq to NotEq", () => {
        const node = RawNode.ofCode("Not", [RawNode.ofCode("Eq", [xAttr, xConst])]);
        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(
            RawNode.ofCode("NotEq", [xAttr, xConst])
        );
    });

    it("translates Not(NotEq) into Eq (==)", () => {
        const node = RawNode.ofCode("Not", [
            RawNode.ofCode("NotEq", [xAttr, xConst]),
        ]);

        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(
            RawNode.ofCode("Eq", [xAttr, xConst])
        );
    });
});

describe("NodeOptimizer: flatten", () => {
    const optimizer = new NodeOptimizer();
    const aNode = rawName("a");
    const bNode = rawName("b");
    const cNode = rawName("c");

    it("Simplifies double negation", () => {
        // not(not(a)) -> a
        const node = RawNode.ofCode("Not", [RawNode.ofCode("Not", [aNode])]);
        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(
            aNode
        );
    });

    it("Simplifies double or", () => {
        const node = RawNode.ofCode("Or", [aNode, RawNode.ofCode("Or", [bNode, cNode])]);
        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(
            RawNode.ofCode("Or", [aNode, bNode, cNode])
        );
    });

    it("Simplifies double and", () => {
        const node = RawNode.ofCode("And", [aNode, RawNode.ofCode("And", [bNode, cNode])]);
        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(
            RawNode.ofCode("And", [aNode, bNode, cNode])
        );
    });
});

describe("NodeOptimizer: expand/reduce", () => {
    const optimizer = new NodeOptimizer();
    const aNode = rawName("a");
    const bNode = rawName("b");
    const cNode = rawName("c");

    it("Distributes And over Or (expand)", () => {
        const node = RawNode.ofCode("And", [RawNode.ofCode("Or", [aNode, bNode]), cNode]);
        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(
            RawNode.ofCode("Or", [
                RawNode.ofCode("And", [aNode, cNode]),
                RawNode.ofCode("And", [bNode, cNode]),
            ])
        );
    });

    it("Doesn't distribute Or over And", () => {
        const node = RawNode.ofCode("Or", [RawNode.ofCode("And", [aNode, bNode]), cNode]);
        const result = optimizer.optimizeNode(node);
        expect(result).toEqual(node);
    });
});
