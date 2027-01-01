import {
    andNodeType,
    AnyRawNode,
    AtomicCondition,
    attrNodeType,
    BinaryNodeType,
    commentNodeType,
    constNodeType,
    eqNodeType,
    gtENodeType,
    gtNodeType,
    inNodeType, isAtomicCondition,
    isJSONPrimitive,
    isNodeTypeCode,
    JSONPrimitive,
    JSONType,
    listNodeType,
    LogicalNaryNode,
    LogicalNaryNodeOrAtomicCondition,
    LogicalNaryNodeType,
    ltENodeType,
    ltNodeType,
    nameNodeType,
    NODE_TYPE_BY_CODE,
    NodeType,
    notEqNodeType,
    notInNodeType,
    notNodeType,
    orNodeType,
    RawBinaryNode,
    RawLogicalNaryNode,
    RawNode,
    RawNodeOrPrimitive,
    RawUnaryNode
} from "./garules-common";

export const RESERVED_NAMES = new Set<string>(["user", "rec", "newRec", "choice"]);

export class RawNodeFactory {
    /**
     * Converts a JSON value into RawNodeOrPrimitive
     * Recursive.
     *
     * - check node code
     * - check number of children
     * - return typed nodes but don't check types
     */
    toRawNode(jsonValue: JSONType): RawNodeOrPrimitive {
        if (isJSONPrimitive(jsonValue)) {
            return jsonValue;
        }

        if (Array.isArray(jsonValue)) {
            const [nodeTypeCode, ...args] = jsonValue;
            if (!isNodeTypeCode(nodeTypeCode)) {
                throw new Error(`Invalid node type: ${nodeTypeCode}`);
            }
            return RawNode.ofType(
                NODE_TYPE_BY_CODE[nodeTypeCode],
                args.map(arg => this.toRawNode(arg as JSONType))
            );
        }

        throw new Error(`Dictionary not supported in toRawNode: ${JSON.stringify(jsonValue)}`);
    }
}

export class NodeOptimizer {
    /*
     * - optimizes expressions: not not, De Morgan law...
     * - expands and reduce or/and : (a or b) and c <=> a and c or b and c
     */
    optimizeNode(node: RawNodeOrPrimitive): RawNodeOrPrimitive {
        if (isJSONPrimitive(node)) {
            // JSON primitive (null, bool, number, string)
            return node;
        }

        switch (node.nodeType) {
            case orNodeType:
                RawNode.assertLogicalNary(node);
                return this.optimizeOr(node);

            case andNodeType:
                RawNode.assertLogicalNary(node);
                return this.optimizeAnd(node);

            case notNodeType:
                RawNode.assertUnary(node);
                return this.optimizeNot(node);

            case inNodeType:
                RawNode.assertBinary(node);
                return this.optimizeInNotIn(node, orNodeType, eqNodeType);

            case notInNodeType:
                RawNode.assertBinary(node);
                return this.optimizeInNotIn(node, andNodeType, notEqNodeType);

            case attrNodeType:
                if (isJSONPrimitive(node.children[0])) {
                    throw new Error("Can't attr on raw node")
                }
                return this.optimizeChildren(node);

            default:
                return this.optimizeChildren(node);
        }
    }

    private optimizeOr(node: RawLogicalNaryNode): RawLogicalNaryNode {
        return this.optimizeNestedOrAnd(node);
    }

    private optimizeNestedOrAnd(node: RawLogicalNaryNode): RawLogicalNaryNode {
        const optimizedChildren = node.children.map(c => this.optimizeNode(c));
        const newChildren = [];
        for (const child of optimizedChildren) {
            if (isJSONPrimitive(child)) {
                throw new Error(`Should not have raw JSON const`);
            } else if (child.nodeType === node.nodeType) { // nested or to flat or
                newChildren.push(...child.children);
            } else {
                newChildren.push(child);
            }
        }
        return RawNode.logicalNary(node.nodeType, newChildren);
    }

    private optimizeAnd(node: RawLogicalNaryNode): RawLogicalNaryNode {
        const optimizedChildren = node.children.map(c => this.optimizeNode(c));
        let tracks: RawLogicalNaryNode[] = [RawNode.logicalNary(andNodeType, [])];
        for (const child of optimizedChildren) {
            if (isJSONPrimitive(child)) {
                tracks.forEach(t => (t.children).push(child));
            } else if (child.nodeType === orNodeType) {
                // multiplication of paths
                const newTracks: RawLogicalNaryNode[] = [];
                for (const track of tracks) {
                    for (const grandChild of child.children) {
                        newTracks.push(
                            RawNode.logicalNary(track.nodeType, [...track.children, grandChild])
                        );
                    }
                }
                tracks = newTracks;
            } else { // And or any node
                tracks.forEach(t => t.children.push(child));
            }
        }
        let expandedNode;
        if (tracks.length === 1) { // we didn't find any and + or
            expandedNode = node
        } else {
            expandedNode = RawNode.logicalNary(orNodeType, tracks);
        }
        return this.optimizeNestedOrAnd(expandedNode);
    }

    private optimizeNot(node: RawUnaryNode): RawNodeOrPrimitive {
        // De Morgan Law, not <...
        const child = node.children[0];
        if (isJSONPrimitive(child)) {
            throw new Error(`Should not have raw JSON const`);
        }

        switch (child.nodeType) {
            case notNodeType:
                // double not
                return this.optimizeNode(child.children[0]);
            case andNodeType:
                // De Morgan law : not (a and b) = not a or not b
                const rawOrNode = RawNode.logicalNary(orNodeType, child.children.map(gr => RawNode.unary(notNodeType, [gr])));
                return this.optimizeNode(rawOrNode);
            case orNodeType:
                // De Morgan law : not (a or b) = not a and not b
                const rawAndNode = RawNode.logicalNary(andNodeType, child.children.map(gr => RawNode.unary(notNodeType, [gr])));
                return this.optimizeNode(rawAndNode);
            case inNodeType:
                // not a in (b, c) : a not in (b, c)
                return this.optimizeNode(RawNode.binary(notInNodeType, child.children));
            case notInNodeType:
                // not a not in (b, c) : a in (b, c)
                return this.optimizeNode(RawNode.binary(inNodeType, child.children));
            case eqNodeType:
                // not a == b : a != b
                return this.optimizeNode(RawNode.binary(notEqNodeType, child.children));
            case notEqNodeType:
                // not a != b : a == b
                return this.optimizeNode(RawNode.binary(eqNodeType, child.children));
            case ltNodeType:
                // not a < b : a >= b
                return this.optimizeNode(RawNode.binary(gtENodeType, child.children));
            case ltENodeType:
                // not a <= b : a > b
                return this.optimizeNode(RawNode.binary(gtNodeType, child.children));
            case gtENodeType:
                // not a >= b : a < b
                return this.optimizeNode(RawNode.binary(ltNodeType, child.children));
            case gtNodeType:
                // not a > b : a <= b
                return this.optimizeNode(RawNode.binary(ltENodeType, child.children));
            default:
                return this.optimizeChildren(node);
        }
    }

    private optimizeInNotIn(node: RawBinaryNode, rootNodeType: LogicalNaryNodeType, cmpNodeType: BinaryNodeType): RawNodeOrPrimitive {
        const [value, container] = node.children;
        if (isJSONPrimitive(value) || isJSONPrimitive(container)) {
            throw new Error(`Should not have raw JSON const`);
        }

        if (container.nodeType === listNodeType) {
            if (container.children.length === 1) {
                const eqNode = RawNode.binary(cmpNodeType, [value, container.children[0]]);
                return this.optimizeNode(eqNode);
            } else {
                const orNode = new RawNode(
                    rootNodeType,
                    container.children.map(v => RawNode.binary(cmpNodeType, [value, v]))
                );
                return this.optimizeNode(orNode);
            }
        } else {
            return this.optimizeChildren(node);
        }
    }

    private optimizeChildren(node: AnyRawNode): AnyRawNode {
        return RawNode.ofType(node.nodeType, node.children.map(c => this.optimizeNode(c)));
    }
}

export class AtomicConditionsReplacer {
    /*
     * Converts a RawNodeOrPrimitive into LogicalNaryNodeOrAtomicCondition
     * Recursive.
     *
     * - optimize expressions
     * - replace
     *
     */
    replaceAtomicConditions(node: RawNodeOrPrimitive): LogicalNaryNodeOrAtomicCondition {
        if (isJSONPrimitive(node)) {
            // JSON primitive (null, bool, number, string)
            return this.primitiveToAtomicCondition(node);
        }

        if (RawNode.isValue(node)) {
            return this.valueToAtomicCondition(node);
        } else if (RawNode.isBinary(node)) {
            return this.translateBinaryOp(node);
        } else if (RawNode.isUnary(node)) {
            return this.translateUnaryOp(node); // should not happen since Not is the only unary operator
        } else if (RawNode.isLogicalNary(node)) {
            const nodeType = node.nodeType;
            NodeType.assertLogicalNary(nodeType);
            return new LogicalNaryNode(nodeType, node.children.map(c => this.replaceAtomicConditions(c)));
        } else {
            throw new Error("Should not happen");
        }
    }

    private translateUnaryOp(node: RawUnaryNode): AtomicCondition {
        let child = node.children[0];
        const inner = this.replaceAtomicConditions(child);
        if (!isAtomicCondition(inner)) {
            throw new Error("No LogicalNaryNode allowed here");
        }
        const operator = node.nodeType.operator;
        let childValue;
        if (node.hasPriorityOver(child)) {
            childValue = `(${inner.value})`; // won't happen (not priority is weak)!!!
        } else {
            childValue = inner.value; // should not happen: every other operator has precedence.
        }
        return {
            value: `${operator} ${childValue}`,
            objDeps: new Set(inner.objDeps),
            node: node,
        };
    }

    private translateBinaryOp(node: RawBinaryNode): AtomicCondition {
        const leftNode = node.children[0];
        const left = this.replaceAtomicConditions(leftNode) as AtomicCondition;
        let leftValue;
        if (node.hasPriorityOver(leftNode)) {
            leftValue = `(${left.value})`;
        } else {
            leftValue = left.value; // should not happen: every other operator has precedence.
        }

        let rightNode = node.children[1];
        const right = this.replaceAtomicConditions(rightNode) as AtomicCondition;
        let rightValue;
        if (node.hasPriorityOver(rightNode)) {
            rightValue = `(${right.value})`;
        } else {
            rightValue = right.value; // should not happen: every other operator has precedence.
        }

        const operator = node.nodeType.operator!;
        return {
            value: `${leftValue} ${operator} ${rightValue}`,
            objDeps: new Set([...left.objDeps, ...right.objDeps]),
            node: node,
        };
    }

    private valueToAtomicCondition(node: RawNodeOrPrimitive): AtomicCondition {
        if (isJSONPrimitive(node)) {
            throw new Error(`Should not have raw JSON const`);
        }

        const nt = node.nodeType;
        switch (nt) {
            case nameNodeType:
                const name = node.children[0] as string;
                if (RESERVED_NAMES.has(name)) {
                    return {value: name, objDeps: new Set([name]), node: node};
                }
                return {value: name, objDeps: new Set(), node: node};
            case attrNodeType:
                const obj = this.valueToAtomicCondition(node.children[0]);
                const attr = node.children[1] as string;
                return {
                    value: `${obj.value}.${attr}`,
                    objDeps: new Set(obj.objDeps),
                    node: node,
                };
            case constNodeType:
                const constVal = node.children[0] as JSONPrimitive;
                return {value: JSON.stringify(constVal), objDeps: new Set(), node: node};
            case commentNodeType:
                const comment = node.children[0] as string;
                return {value: `Comment[${comment}]`, objDeps: new Set(), node: node};
            case listNodeType:
                const conditions = node.children.map(v => this.replaceAtomicConditions(v));
                const values = conditions.map(nodeOrCondition => (nodeOrCondition as AtomicCondition).value);
                const deps = new Set<string>();
                conditions.forEach(v => {
                    (v as AtomicCondition).objDeps.forEach(dep => {
                        deps.add(dep);
                    })
                });
                return {
                    value: "[" + values.join(", ") + "]",
                    objDeps: deps,
                    node: node
                };
        }
        // fallback
        return {value: `err${JSON.stringify(node)}`, objDeps: new Set(), node: node};
    }

    private primitiveToAtomicCondition(node: JSONPrimitive): AtomicCondition {
        return {value: String(node), objDeps: new Set(), node: node};
    }
}

export class ParsedFormulaProcessor {
    private factory: RawNodeFactory;
    private optimizer: NodeOptimizer;
    private replacer: AtomicConditionsReplacer;

    static create(): ParsedFormulaProcessor {
        return new ParsedFormulaProcessor(new RawNodeFactory(), new NodeOptimizer(), new AtomicConditionsReplacer());
    }

    constructor(factory: RawNodeFactory, optimizer: NodeOptimizer, replacer: AtomicConditionsReplacer) {
        this.factory = factory;
        this.optimizer = optimizer;
        this.replacer = replacer;
    }

    processParsedFormula(aclFormulaParsed: JSONType): LogicalNaryNodeOrAtomicCondition {
        const rawNode = this.factory.toRawNode(aclFormulaParsed);
        const node = this.optimizer.optimizeNode(rawNode);
        return this.replacer.replaceAtomicConditions(node);
    }
}