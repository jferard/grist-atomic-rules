/*
   Copyright 2026 DGFiP / DTNum / Fabrique Numérique

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
*/
import {OdsDocument} from "odf-kit";
import {GARHTMLPageHandler} from "./garules-page";
import {
    ACLRule,
    ALLOWED,
    andNodeType, AnyRawNode,
    asFinal,
    AtomicCondition,
    atomicConditionsToExpression,
    AtomicRule,
    attrNodeType,
    BinaryNodeType,
    commentNodeType,
    constNodeType,
    CrudLitteral,
    eqNodeType,
    FinalNode,
    FinalNodeOrAtomicCondition,
    FORBIDDEN,
    getOrDefault,
    gtENodeType,
    gtNodeType,
    inNodeType,
    isAtomicCondition,
    isCrudLitteral,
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
    nameNodeType, NaryNodeType,
    NODE_TYPE_BY_CODE, NodeType,
    notEqNodeType,
    notInNodeType,
    notNodeType,
    OneColResource,
    orNodeType,
    Permission,
    rawAttr,
    RawBinaryNode, RawLogicalNaryNode,
    rawName,
    RawNode,
    RawNodeOrPrimitive,
    RawUnaryNode,
    Resource
} from "./garules-common";
import {ColType, createRulesLinter, UserAttrs} from "./garules-lint";

/** straight from the table */
export interface RawACLRule {
    resource: number;
    aclFormula: string;
    aclFormulaParsed: JSONType;
    permissionsText: string; // eg. "+CRU-D"
    memo: string;
    rulePos: number;
}

export interface RawResource {
    id: number;
    tableId: string;
    colIds: string; // comma separated string
}

/** Interprets the chain "+CRU-D" as a Permissions object */
export function parseACLPermissionsText(text: string | null): Set<Permission> {
    const perms = new Set<Permission>();
    if (text === null) {
        return perms;
    }

    let sign = "?";
    for (const ch of text) {
        if (ch === "+" || ch === "-") {
            sign = ch;
        } else if (isCrudLitteral(ch)) {
            let permission = Permission.of(ch, (sign === "+"));
            perms.add(permission);
        } else {
            throw new Error(`Invalid permission character: ${ch}`);
        }
    }
    return perms;
}


const DEFAULT_POS = 9999;

const DEFAULT_ACL_RULES: ACLRule[] = [
    new ACLRule(new Resource("*", ["*"]), {
        value: "user.Access == OWNER",
        objDeps: new Set(["user"]),
        node: RawNode.binary(eqNodeType, [
            rawAttr("user", "Access"),
            rawName("OWNER")
        ])
    }, parseACLPermissionsText("+CRUD"), "fixed default rules (OWNER)", DEFAULT_POS, "user.Access == OWNER"),
    new ACLRule(new Resource("*", ["*"]), {
        value: "user.Access == EDITOR",
        objDeps: new Set(["user"]),
        node: RawNode.binary(eqNodeType, [
            rawAttr("user", "Access"),
            rawName("EDITOR")
        ])
    }, parseACLPermissionsText("+CRUD"), "fixed default rules (EDITOR)", DEFAULT_POS, "user.Access == EDITOR"),
    new ACLRule(new Resource("*", ["*"]), {
        value: "user.Access == VIEWER",
        objDeps: new Set(["user"]),
        node: RawNode.binary(eqNodeType, [
            rawAttr("user", "Access"),
            rawName("EDITOR")
        ])
    }, parseACLPermissionsText("+R-CUD"), "fixed default rules (VIEWER)", DEFAULT_POS, "user.Access == VIEWER"),
    new ACLRule(new Resource("*", ["*"]), {
        value: "*",
        objDeps: new Set(),
        node: RawNode.binary(eqNodeType, [
            rawAttr("user", "Access"),
            rawName("EDITOR")
        ])
    }, parseACLPermissionsText("-CRUD"), "fixed default rules (all)", DEFAULT_POS, ""),
];


export const RESERVED_NAMES = new Set<string>(["user", "rec", "newRec", "choice"]);

/** Mapping right code → label */
export const NAME_BY_PERMISSION_CODE: Record<CrudLitteral, string> = {
    C: "Create",
    R: "Read",
    U: "Update",
    D: "Delete",
    S: "Structure",
};

export const PERMISSION_CODE_BY_NAME: Record<string, CrudLitteral> = {
    Create: "C",
    Read: "R",
    Update: "U",
    Delete: "D",
    Structure: "S",
};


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

export class NodeTranslator {
    /**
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

        const nodeType = node.nodeType;
        switch (node.nodeType) {
            case orNodeType:
            case andNodeType:
                return new LogicalNaryNode(
                    nodeType as LogicalNaryNodeType,
                    node.children.map(c => this.replaceAtomicConditions(c))
                );

            case notNodeType:
                RawNode.assertUnary(node);
                return this.translateNot(node);

            case inNodeType:
                RawNode.assertBinary(node);
                return this.expandInNotIn(node, orNodeType, eqNodeType);

            case notInNodeType:
                RawNode.assertBinary(node);
                return this.expandInNotIn(node, andNodeType, notEqNodeType);

            default:
                if (RawNode.isValue(node)) {
                    return this.valueToAtomicCondition(node);
                } else if (RawNode.isBinary(node)) {
                    return this.translateBinaryOp(node);
                } else if (RawNode.isUnary(node)) {
                    return this.translateUnaryOp(node); // should not happen since Not is the only unary operator
                } else { // default case
                    return this.valueToAtomicCondition(node);
                }
        }
    }

    private translateNot(node: RawUnaryNode): LogicalNaryNodeOrAtomicCondition {
        // De Morgan Law, not <...
        const child = node.children[0];
        if (isJSONPrimitive(child)) {
            return this.translateUnaryOp(node);
        }

        switch (child.nodeType) {
            case notNodeType:
                // double not
                return this.replaceAtomicConditions(child.children[0]);
            case andNodeType:
                // De Morgan law : not (a and b) = not a or not b
                const rawOrNode = RawNode.logicalNary(orNodeType, child.children.map(gr => RawNode.unary(notNodeType, [gr])));
                return this.replaceAtomicConditions(rawOrNode);
            case orNodeType:
                // De Morgan law : not (a or b) = not a and not b
                const rawAndNode = RawNode.logicalNary(andNodeType, child.children.map(gr => RawNode.unary(notNodeType, [gr])));
                return this.replaceAtomicConditions(rawAndNode);
            case inNodeType:
                // not a in (b, c) : a not in (b, c)
                return this.replaceAtomicConditions(RawNode.binary(notInNodeType, child.children));
            case notInNodeType:
                // not a not in (b, c) : a in (b, c)
                return this.replaceAtomicConditions(RawNode.binary(inNodeType, child.children));
            case eqNodeType:
                // not a == b : a != b
                return this.replaceAtomicConditions(RawNode.binary(notEqNodeType, child.children));
            case notEqNodeType:
                // not a != b : a == b
                return this.replaceAtomicConditions(RawNode.binary(eqNodeType, child.children));
            case ltNodeType:
                // not a < b : a >= b
                return this.replaceAtomicConditions(RawNode.binary(gtENodeType, child.children));
            case ltENodeType:
                // not a <= b : a > b
                return this.replaceAtomicConditions(RawNode.binary(gtNodeType, child.children));
            case gtENodeType:
                // not a >= b : a < b
                return this.replaceAtomicConditions(RawNode.binary(ltNodeType, child.children));
            case gtNodeType:
                // not a > b : a <= b
                return this.replaceAtomicConditions(RawNode.binary(ltENodeType, child.children));
            default:
                return this.translateUnaryOp(node);
        }
    }

    private expandInNotIn(node: RawBinaryNode, rootNodeType: LogicalNaryNodeType, cmpNodeType: BinaryNodeType): LogicalNaryNodeOrAtomicCondition {
        const [value, container] = node.children;
        if (isJSONPrimitive(container)) {
            return this.translateBinaryOp(node);
        }

        if (container.nodeType === listNodeType) {
            if (container.children.length === 1) {
                const eqNode = RawNode.binary(cmpNodeType, [value, container.children[0]]);
                return this.replaceAtomicConditions(eqNode);
            } else {
                const orNode = new RawNode(
                    rootNodeType,
                    container.children.map(v => RawNode.binary(cmpNodeType, [value, v]))
                );
                return this.replaceAtomicConditions(orNode);
            }
        } else {
            return this.translateBinaryOp(node);
        }
    }

    private translateUnaryOp(node: RawUnaryNode): AtomicCondition {
        let child = node.children[0];
        const inner = this.replaceAtomicConditions(child) as AtomicCondition;
        const operator = node.nodeType.operator;
        let childValue;
        if (node.hasPriorityOver(child)) {
            childValue = `(${inner.value})`;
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
            // JSON primitive (null, bool, number, string)
            return this.primitiveToAtomicCondition(node);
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
                    value: "["+values.join(", ")+"]",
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

            default:
                return this.optimizeChildren(node);
        }
    }

    private optimizeOr(node: RawLogicalNaryNode) : RawLogicalNaryNode {
        return this.optimizeNestedOrAnd(node);
    }

    private optimizeNestedOrAnd(node: RawLogicalNaryNode) : RawLogicalNaryNode {
        const optimizedChildren = node.children.map(c => this.optimizeNode(c));
        const newChildren = [];
        for (const child of optimizedChildren) {
            if (isJSONPrimitive(child)) {
                newChildren.push(child);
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
            return node;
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
        if (isJSONPrimitive(container)) {
            return node;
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
        const inner = this.replaceAtomicConditions(child) as AtomicCondition;
        const operator = node.nodeType.operator;
        let childValue;
        if (node.hasPriorityOver(child)) {
            childValue = `(${inner.value})`;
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
            // JSON primitive (null, bool, number, string)
            return this.primitiveToAtomicCondition(node);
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
                    value: "["+values.join(", ")+"]",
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

export class RawACLRuleProcessor {
    private resourceById: Map<number, Resource>;
    private formulaProcessor: ParsedFormulaProcessor

    static create(resourceById: Map<number, Resource>): RawACLRuleProcessor {
        return new RawACLRuleProcessor(
            resourceById, ParsedFormulaProcessor.create());
    }

    private constructor(resourceById: Map<number, Resource>, formulaProcessor: ParsedFormulaProcessor) {
        this.resourceById = resourceById;
        this.formulaProcessor = formulaProcessor;
    }

    processRawRules(rawRules: RawACLRule[]): ACLRule[] {
        /**
         * Transforms a RawACLRule list into an ACLRule
         * Adds default rules.
         * */
        const allRules: ACLRule[] = [];
        for (const rawRule of rawRules) {
            const rule = this.processRawRule(rawRule);
            if (rule !== null) {
                allRules.push(rule);
            }
        }
        allRules.push(...DEFAULT_ACL_RULES);
        return allRules;
    }

    /** Processes a raw rule into an array of atomic rules */
    processRawRule(rawRule: RawACLRule): ACLRule | null {
        const resource = this.resourceById.get(rawRule.resource);
        if (!resource) {
            throw new Error(`Resource ${rawRule.resource} not found`);
        }

        const tableId = resource.tableId;
        if (tableId === "*SPECIAL") { // ignore seed rules
            return null;
        }
        let finalNode = this.extractNode(rawRule);
        const permissions = parseACLPermissionsText(rawRule.permissionsText);
        return new ACLRule(resource, finalNode, permissions, rawRule.memo, rawRule.rulePos, rawRule.aclFormula);
    }

    private extractNode(rawRule: RawACLRule): LogicalNaryNodeOrAtomicCondition {
        return this.formulaProcessor.processParsedFormula(rawRule.aclFormulaParsed);
    }
}

export class NodeCleaner {
    /**
     * Cleans a node. Applies "expand" then "reduce".
     */
    cleanNode(node: LogicalNaryNodeOrAtomicCondition): LogicalNaryNodeOrAtomicCondition {
        const expanded = this.expand(node);
        return this.reduce(expanded);
    }

    /** Expands Or / And */
    expand(node: LogicalNaryNodeOrAtomicCondition): LogicalNaryNodeOrAtomicCondition {
        if (isAtomicCondition(node)) {
            return node;
        }

        const nodeType = node.nodeType;

        if (nodeType === orNodeType) {
            const expandedChildren = node.children.map(c => this.expand(c));
            return new LogicalNaryNode(orNodeType, expandedChildren);
        }
        if (nodeType === andNodeType) {
            const expandedChildren = node.children.map(c => this.expand(c));
            let tracks: LogicalNaryNode[] = [new LogicalNaryNode(andNodeType, [])];
            for (const child of expandedChildren) {
                if (isAtomicCondition(child)) {
                    tracks.forEach(t => (t.children).push(child));
                } else if (child.nodeType === orNodeType) {
                    // multiplication of paths
                    const newTracks: LogicalNaryNode[] = [];
                    for (const track of tracks) {
                        for (const grand of child.children) {
                            newTracks.push(
                                new LogicalNaryNode(track.nodeType, [...track.children, grand])
                            );
                        }
                    }
                    tracks = newTracks;
                } else { // And or any node
                    tracks.forEach(t => t.children.push(child));
                }
            }
            if (tracks.length === 1) { // we didn't find any and + or
                return node
            } else {
                return new LogicalNaryNode(orNodeType, tracks);
            }
        }

        // any other node => return the node
        return node;
    }

    /** Reduces same types */
    reduce(node: LogicalNaryNodeOrAtomicCondition): LogicalNaryNodeOrAtomicCondition {
        if (isAtomicCondition(node)) {
            return node;
        }

        const nodeType = node.nodeType;

        if (nodeType === orNodeType) {
            const reducedChildren = node.children.map(c => this.reduce(c));
            const newChildren: Array<LogicalNaryNodeOrAtomicCondition> = [];
            for (const child of reducedChildren) {
                if (isAtomicCondition(child)) {
                    newChildren.push(child);
                } else if (child.nodeType === orNodeType) {
                    newChildren.push(...child.children);
                } else {
                    newChildren.push(child);
                }
            }
            return new LogicalNaryNode(orNodeType, newChildren);
        }

        if (nodeType === andNodeType) {
            const reducedChildren = node.children.map(c => this.reduce(c));
            const newChildren: Array<LogicalNaryNodeOrAtomicCondition> = [];
            for (const child of reducedChildren) {
                if (isAtomicCondition(child)) {
                    newChildren.push(child);
                } else if (child.nodeType === andNodeType) {
                    newChildren.push(...child.children);
                } else {
                    newChildren.push(child);
                }
            }
            return new LogicalNaryNode(andNodeType, newChildren);
        }

        return node;
    }
}

export class RulesAtomizer {
    atomizeRules(rules: ACLRule[]) {
        const atomicRules = rules.flatMap(rule => this.atomizeRule(rule));
        return atomicRules.sort(AtomicRule.compare);
    }

    atomizeRule(aclRule: ACLRule): AtomicRule[] {
        const node = aclRule.node;
        if (node instanceof LogicalNaryNode && node.nodeType === orNodeType) {
            // each node Or is split into several rules
            const result: AtomicRule[] = [];
            for (const child of node.children) {
                result.push(...this.secureToAtomic(aclRule, child));
            }
            return result;
        } else {
            return this.secureToAtomic(aclRule, node);
        }
    }

    private secureToAtomic(aclRule: ACLRule, node: LogicalNaryNodeOrAtomicCondition): AtomicRule[] {
        const finalNode = asFinal(node);
        return this.toAtomic(aclRule, finalNode);
    }

    private toAtomic(aclRule: ACLRule, node: FinalNodeOrAtomicCondition): AtomicRule[] {
        const helper = new NodeHelper();
        let {users, recs} = helper.findUsersAndRecs(node);

        const result: AtomicRule[] = [];
        for (const colId of aclRule.resource.colIds) {
            const resource = new OneColResource(aclRule.resource.tableId, colId);
            for (const permission of [...aclRule.permissions].sort(Permission.cmp)) {
                const atomicRule = new AtomicRule(
                    users, permission, resource, recs, aclRule, new Set(aclRule.lintResults));
                result.push(atomicRule);
            }
        }
        return result;
    }
}

export class Extractor {
    extractConsts(node: RawNodeOrPrimitive): Set<JSONPrimitive> {
        const ret = new Set<JSONPrimitive>();
        const stack: RawNodeOrPrimitive[] = [node];
        while (stack.length > 0) {
            const cur = stack.pop()!;

            if (isJSONPrimitive(cur)) {
                continue;
            }

            const nodeType = cur.nodeType;
            if (nodeType === constNodeType) {
                ret.add(cur.children[0] as JSONPrimitive);
            } else {
                stack.push(...cur.children);
            }
        }
        return ret;
    }

    extractNames(node: RawNodeOrPrimitive): Set<string> {
        const ret = new Set<string>();
        const stack: RawNodeOrPrimitive[] = [node];
        while (stack.length > 0) {
            const cur = stack.pop()!;

            if (isJSONPrimitive(cur)) {
                continue;
            }

            const nodeType = cur.nodeType;
            if (nodeType === nameNodeType) {
                ret.add(cur.children[0] as string);
            } else {
                stack.push(...cur.children);
            }
        }
        return ret;
    }

    extractUserAttrs(node: RawNodeOrPrimitive): Array<Array<string>> {
        const attrNodes = new Set<RawNode>();
        const stack: RawNodeOrPrimitive[] = [node];
        while (stack.length > 0) {
            const cur = stack.pop()!;

            if (isJSONPrimitive(cur)) {
                continue;
            }

            const nodeType = cur.nodeType;
            if (nodeType === attrNodeType) {
                attrNodes.add(cur as RawNode);
            } else {
                stack.push(...cur.children);
            }
        }

        const ret = [];
        for (const attrNode of attrNodes) {
            const nameAndAttrs = this.gatherAttrs(attrNode);
            if (nameAndAttrs.length === 0) {
                continue;
            }
            const [name, ...attrs] = nameAndAttrs;
            if (name === "user" && attrs.length > 0) {
                ret.push(attrs);
            }
        }
        return ret;
    }

    gatherAttrs(attrNode: RawNode): string[] {
        const attrs = [];
        let cur = attrNode;
        while (cur.nodeType === attrNodeType) {
            let [target, attr] = cur.children;
            attrs.unshift(attr as string);
            cur = target as RawNode;
        }
        if (cur.nodeType === nameNodeType) {
            const name = cur.children[0] as string;
            return [name, ...attrs];
        } else {
            console.warn(`Attr of ${cur}`);
            return []
        }
    }
}

export class NodeHelper {
    /**
     * Search for users (`user.*`) and records (`rec.*` ou `newRec.*`)
     *
     * Returns two arrays `[recExpressions, userExpressions]`
     */
    findUsersAndRecs(node: FinalNodeOrAtomicCondition): { users: AtomicCondition[], recs: AtomicCondition[] } {
        const users: Set<AtomicCondition> = new Set();
        const recs: Set<AtomicCondition> = new Set();

        function walkCondition(condition: AtomicCondition) {
            if (condition.objDeps.has("rec") || condition.objDeps.has("newRec")) {
                recs.add(condition);
            } else if (condition.objDeps.has("user")) {
                users.add(condition);
            } else if (condition.value !== "") {
                recs.add(condition);
            }
        }

        if (isAtomicCondition(node)) {
            walkCondition(node);
        } else if (node instanceof FinalNode) {
            for (const child of node.children) {
                walkCondition(child);
            }
        }
        return {users: Array.from(users).sort(), recs: Array.from(recs).sort()};
    }
}

export class RowsFactory {
    atomicRulesToCSVRows(atomicRules: AtomicRule[]): string[][] {
        const rows: string[][] = [];

        const header = [
            "N",
            "User",
            "Action",
            "Table",
            "Column",
            "Expression",
            "Status",
            "Memo",
            "Linter",
            "ParentRule",
        ];
        rows.push(header);

        let n = 0;
        for (const rule of atomicRules) {
            n += 1;
            let row = this.atomicRuleToCSVRow(rule, n);
            rows.push(row);
        }
        return rows;
    }

    private atomicRuleToCSVRow(rule: AtomicRule, n: number) {
        const usersExpression = atomicConditionsToExpression(rule.users);
        const recExpression = atomicConditionsToExpression(rule.recs);

        const operation = NAME_BY_PERMISSION_CODE[rule.permission.code];
        return [
            n.toString(),
            usersExpression,
            operation ?? "",
            rule.resource.tableId,
            rule.resource.colId,
            recExpression,
            rule.permission.value ? ALLOWED : FORBIDDEN,
            rule.memo,
            rule.sortedLintCodes.join(" "),
            rule.parentRule.summary(),
        ];
    }
}

export class RulesFactory {
    async createAtomicRules(docApi: grist.GristDocAPI): Promise<AtomicRule[]> {
        const resourceTable = await docApi.fetchTable("_grist_ACLResources");
        const rulesTable = await docApi.fetchTable("_grist_ACLRules");
        let userAttrs = this.findUserAttrs(rulesTable);

        const tablesTable = await docApi.fetchTable("_grist_Tables");
        const columnsTable = await docApi.fetchTable("_grist_Tables_column");

        let colTypeByColIdByTableId = this.findColumnsTypes(tablesTable, columnsTable);
        const rawResources = this.readRawResources(resourceTable);
        const rawRules = this.readRawRules(rulesTable);

        return this.createLintedRules(rawResources, rawRules, colTypeByColIdByTableId, userAttrs);
    }

    private findUserAttrs(rulesTable: grist.TableData) {
        let userAttrs = undefined;
        for (const userAttrsText of rulesTable.userAttributes) {
            if (userAttrsText !== "") {
                userAttrs = this.parseJSON(userAttrsText as string);
                break;
            }
        }
        console.info("userAttrs", userAttrs);
        return userAttrs;
    }


    findColumnsTypes(tablesTable: grist.TableData, columnsTable: grist.TableData): Map<string, Map<string, ColType>> {
        const tablesIdById = new Map<number, string>();
        tablesTable.id.forEach((id, index) => {
            tablesIdById.set(id, tablesTable.tableId[index] as string);
        });

        const colTypeByColIdByTableId = new Map<string, Map<string, ColType>>();
        columnsTable.id.forEach((_id, index) => {
            const colId = columnsTable.colId[index] as string;
            if (colId.startsWith("gristHelper_")) {
                return;
            }
            const tableId = tablesIdById.get(columnsTable.parentId[index] as number)!;
            const colTypeStr = columnsTable.type[index] as string;
            const widgetStr = columnsTable.widgetOptions[index] as string;
            let colType = this.parseColTypeStr(colTypeStr, widgetStr);
            if (colType !== null) {
                const colTypeByColId = getOrDefault(colTypeByColIdByTableId, tableId, _ => new Map<string, ColType>());
                colTypeByColId.set(colId, colType);
            }
        });
        return colTypeByColIdByTableId;
    }

    private parseColTypeStr(colTypeStr: string, widgetStr: string): ColType | null {
        switch (colTypeStr) {
            case "ManualSortPos":
                return null;
            case "Text":
            case "Numeric":
            case "Date":
            case "Int":
            case "Any":
            case "Bool":
                return {type: colTypeStr};
            case "Choice":
                const jsonWidget = JSON.parse(widgetStr);
                return {type: "Choice", values: jsonWidget["choices"]};
            default:
                const arr = colTypeStr.split(":");
                switch (arr[0]) {
                    case "Ref":
                        return {type: "Ref", tableId: arr[1]};
                    case "RefList":
                        return {type: "RefList", tableId: arr[1]};
                    case "DateTime":
                        return {type: "DateTime", timeZone: arr[1]};
                }
        }
        console.error("Unkown type", colTypeStr);
        return null;
    }

    createLintedRules(
        rawResources: RawResource[], rawRules: RawACLRule[],
        colTypeByColIdByTableId: Map<string, Map<string, ColType>>, userAttrs?: UserAttrs): AtomicRule[] {

        const [rules, atomicRules] = this.createRules(rawResources, rawRules);

        const linter = createRulesLinter(colTypeByColIdByTableId, userAttrs);
        linter.lintRulesInPlace(rules);
        linter.lintAtomicRulesInPlace(atomicRules);

        return atomicRules;
    }

    readRawResources(resourceTable: grist.TableData): RawResource[] {
        const rawResources: RawResource[] = [];
        resourceTable.id.forEach((id: number, index: number) => {
            const resource = {
                id: id,
                tableId: resourceTable.tableId[index] as string,
                colIds: resourceTable.colIds[index] as string
            };
            rawResources.push(resource);
        });
        return rawResources;
    }

    readRawRules(rulesTable: grist.TableData): RawACLRule[] {
        const rawRules: RawACLRule[] = [];
        rulesTable.id.forEach((_id: number, index: number) => {
            const formulaJsonText = rulesTable.aclFormulaParsed[index] as string;
            const rawRule = {
                resource: rulesTable.resource[index] as number,
                aclFormula: rulesTable.aclFormula[index] as string,
                aclFormulaParsed: this.parseJSON(formulaJsonText),
                permissionsText: rulesTable.permissionsText[index] as string,
                memo: rulesTable.memo[index] as string,
                rulePos: rulesTable.rulePos[index] as number,
            };
            rawRules.push(rawRule);
        });
        return rawRules;
    }

    private parseJSON(jsonText: string) {
        if (jsonText !== "") {
            return JSON.parse(jsonText);
        } else {
            return "";
        }
    }

    createRules(rawResources: RawResource[], rawRules: RawACLRule[]): [ACLRule[], AtomicRule[]] {
        const resourceById = this.buildResourcesById(rawResources);

        // Transform raw rules
        const processor = RawACLRuleProcessor.create(resourceById);
        const rules = processor.processRawRules(rawRules);
        const atomicRules = new RulesAtomizer().atomizeRules(rules);
        return [rules, atomicRules];
    }

    private buildResourcesById(rawResources: RawResource[]): Map<number, Resource> {
        const resourceById = new Map<number, Resource>();
        for (const rawResource of rawResources) {
            const resource = new Resource(rawResource.tableId, rawResource.colIds.split(","));
            resourceById.set(rawResource.id, resource);
        }
        return resourceById;
    }
}

export class RulesExporter {
    async buildRows(docApi: grist.GristDocAPI): Promise<string[][]> {
        const atomicRules = await new RulesFactory().createAtomicRules(docApi);
        const rowsFactory = new RowsFactory();
        return rowsFactory.atomicRulesToCSVRows(atomicRules);
    }

    private async generateDocument(rows: any[][]): Promise<Uint8Array<ArrayBufferLike>> {
        const doc = new OdsDocument();
        const sheet = doc.addSheet("AtomicRules");

        sheet.addRow(rows[0], {
            bold: true,
            backgroundColor: "#DDDDDD",
            align: "center",
        });

        for (let row of rows.slice(1)) {
            sheet.addRow(row);
        }

        sheet.freezeRows(1);

        return await doc.save();
    }

    async downloadDocument(rows: any[][], name: string) {
        const bytes = await this.generateDocument(rows);
        const blob = new Blob([new Uint8Array(bytes)], {
            type: "application/vnd.oasis.opendocument.spreadsheet",
        });
        this.download(blob, name);
    }

    download(zipContent: Blob, suggestedName: string) {
        const url = URL.createObjectURL(zipContent);

        // begin horrible hack
        const a = document.createElement("a");
        a.href = url;
        a.download = suggestedName;

        document.body.appendChild(a);
        a.click();
        URL.revokeObjectURL(url);
        document.body.removeChild(a);
        // end horrible hack
    }
}

export async function exportRules(rows: string[][]) {
    const exporter = new RulesExporter();
    await exporter.downloadDocument(rows, "atomic_rules.ods")
}

export {GARHTMLPageHandler}