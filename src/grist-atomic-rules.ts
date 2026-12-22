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
    andNodeType,
    asFinal,
    AtomicRule,
    attrNodeType,
    BinaryNodeType,
    commentNodeType,
    constNodeType,
    CrudLitteral,
    eqNodeType,
    FinalNode,
    FinalNodeOrLeaf,
    FORBIDDEN, getOrDefault,
    gtENodeType,
    gtNodeType,
    inNodeType,
    isCrudLitteral,
    isJSONPrimitive,
    isLeaf,
    isNodeTypeCode,
    JSONPrimitive,
    JSONType,
    Leaf,
    leavesToExpression,
    listNodeType,
    ltENodeType,
    ltNodeType,
    nameNodeType,
    NaryNode,
    NaryNodeOrLeaf,
    NaryNodeType,
    notEqNodeType,
    notInNodeType,
    notNodeType,
    OneColResource,
    orNodeType,
    Permission,
    RawNode,
    RawNodeOrPrimitive,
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
        node: RawNode.of("Eq", [
            RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Access"]),
            RawNode.of("Name", ["OWNER"])
        ])
    }, parseACLPermissionsText("+CRUD"), "fixed default rules (OWNER)", DEFAULT_POS, "user.Access == OWNER"),
    new ACLRule(new Resource("*", ["*"]), {
        value: "user.Access == EDITOR",
        objDeps: new Set(["user"]),
        node: RawNode.of("Eq", [
            RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Access"]),
            RawNode.of("Name", ["EDITOR"])
        ])
    }, parseACLPermissionsText("+CRUD"), "fixed default rules (EDITOR)", DEFAULT_POS, "user.Access == EDITOR"),
    new ACLRule(new Resource("*", ["*"]), {
        value: "user.Access == VIEWER",
        objDeps: new Set(["user"]),
        node: RawNode.of("Eq", [
            RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Access"]),
            RawNode.of("Name", ["EDITOR"])
        ])
    }, parseACLPermissionsText("+R-CUD"), "fixed default rules (VIEWER)", DEFAULT_POS, "user.Access == VIEWER"),
    new ACLRule(new Resource("*", ["*"]), {
        value: "*",
        objDeps: new Set(),
        node: RawNode.of("Eq", [
            RawNode.of("Attr", [RawNode.of("Name", ["user"]), "Access"]),
            RawNode.of("Name", ["EDITOR"])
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
     */
    toRawNode(jsonValue: JSONType): RawNodeOrPrimitive {
        if (isJSONPrimitive(jsonValue)) {
            return jsonValue;
        }

        if (Array.isArray(jsonValue)) {
            const [nodeType, ...args] = jsonValue;
            if (!isNodeTypeCode(nodeType)) {
                throw new Error(`Invalid node type: ${nodeType}`);
            }
            return RawNode.of(
                nodeType,
                args.map(arg => this.toRawNode(arg as JSONType))
            );
        }

        throw new Error(`Dictionary not supported in toRawNode: ${JSON.stringify(jsonValue)}`);
    }
}

export class NodeCleaner {
    /**
     * Cleans a node. Applies "expand" then "reduce".
     */
    cleanNode(node: NaryNodeOrLeaf): NaryNodeOrLeaf {
        const expanded = this.expand(node);
        return this.reduce(expanded);
    }

    /** Expands Or / And */
    expand(node: NaryNodeOrLeaf): NaryNodeOrLeaf {
        if (isLeaf(node)) {
            return node;
        }

        const nodeType = node.nodeType;

        if (nodeType === orNodeType) {
            const expandedChildren = node.children.map(c => this.expand(c));
            return new NaryNode(orNodeType, expandedChildren);
        }
        if (nodeType === andNodeType) {
            const expandedChildren = node.children.map(c => this.expand(c));
            let tracks: NaryNode[] = [new NaryNode(andNodeType, [])];
            for (const child of expandedChildren) {
                if (isLeaf(child)) {
                    tracks.forEach(t => (t.children).push(child));
                } else if (child.nodeType === orNodeType) {
                    // multiplication of paths
                    const newTracks: NaryNode[] = [];
                    for (const track of tracks) {
                        for (const grand of child.children) {
                            newTracks.push(
                                new NaryNode(track.nodeType, [...track.children, grand])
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
                return new NaryNode(orNodeType, tracks);
            }
        }

        // any other node => return the node
        return node;
    }

    /** Reduces same types */
    reduce(node: NaryNodeOrLeaf): NaryNodeOrLeaf {
        if (isLeaf(node)) {
            return node;
        }

        const nodeType = node.nodeType;

        if (nodeType === orNodeType) {
            const reducedChildren = node.children.map(c => this.reduce(c));
            const newChildren: Array<NaryNodeOrLeaf> = [];
            for (const child of reducedChildren) {
                if (isLeaf(child)) {
                    newChildren.push(child);
                } else if (child.nodeType === orNodeType) {
                    newChildren.push(...child.children);
                } else {
                    newChildren.push(child);
                }
            }
            return new NaryNode(orNodeType, newChildren);
        }

        if (nodeType === andNodeType) {
            const reducedChildren = node.children.map(c => this.reduce(c));
            const newChildren: Array<NaryNodeOrLeaf> = [];
            for (const child of reducedChildren) {
                if (isLeaf(child)) {
                    newChildren.push(child);
                } else if (child.nodeType === andNodeType) {
                    newChildren.push(...child.children);
                } else {
                    newChildren.push(child);
                }
            }
            return new NaryNode(andNodeType, newChildren);
        }

        return node;
    }
}

export class RawACLRuleProcessor {
    private resourceById: Map<number, Resource>;
    private translator: LeafTranslator;
    private factory: RawNodeFactory;
    private cleaner: NodeCleaner;

    static create(resourceById: Map<number, Resource>): RawACLRuleProcessor {
        return new RawACLRuleProcessor(
            resourceById, new LeafTranslator(), new RawNodeFactory(), new NodeCleaner());
    }

    private constructor(resourceById: Map<number, Resource>, translator: LeafTranslator, factory: RawNodeFactory, cleaner: NodeCleaner) {
        this.resourceById = resourceById;
        this.translator = translator;
        this.factory = factory;
        this.cleaner = cleaner;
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
        let finalNode = this.#extractNode(rawRule);
        const permissions = parseACLPermissionsText(rawRule.permissionsText);
        return new ACLRule(resource, finalNode, permissions, rawRule.memo, rawRule.rulePos, rawRule.aclFormula);
    }

    #extractNode(rawRule: RawACLRule): NaryNodeOrLeaf {
        const rawNode = this.factory.toRawNode(rawRule.aclFormulaParsed);
        const node = this.translator.replaceLeaves(rawNode);
        return this.cleaner.cleanNode(node);
    }
}

export class RulesAtomizer {
    atomizeRules(rules: ACLRule[]) {
        const atomicRules = rules.flatMap(rule => this.atomizeRule(rule));
        return atomicRules.sort(AtomicRule.compare);
    }

    atomizeRule(aclRule: ACLRule): AtomicRule[] {
        const node = aclRule.node;
        if (node instanceof NaryNode && node.nodeType === orNodeType) {
            // each node Or is split into several rules
            const result: AtomicRule[] = [];
            for (const child of node.children) {
                result.push(...this.#secureToAtomic(aclRule, child));
            }
            return result;
        } else {
            return this.#secureToAtomic(aclRule, node);
        }
    }

    #secureToAtomic(aclRule: ACLRule, node: NaryNodeOrLeaf): AtomicRule[] {
        const finalNode = asFinal(node);
        return this.#toAtomic(aclRule, finalNode);
    }

    #toAtomic(aclRule: ACLRule, node: FinalNodeOrLeaf): AtomicRule[] {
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

export class LeafTranslator {
    replaceLeaves(node: RawNodeOrPrimitive): NaryNodeOrLeaf {
        if (isJSONPrimitive(node)) {
            // JSON primitive (null, bool, number, string)
            return this.primitiveToLeaf(node);
        }

        const nodeType = node.nodeType;
        switch (nodeType) {
            case orNodeType:
            case andNodeType:
                return new NaryNode(
                    nodeType as NaryNodeType,
                    node.children.map(c => this.replaceLeaves(c))
                );

            case notNodeType:
                return this.#translateNot(node);

            case inNodeType:
                return this.#expandInNotIn(node, orNodeType as NaryNodeType, eqNodeType);

            case notInNodeType:
                return this.#expandInNotIn(node, andNodeType, notEqNodeType);

            default:
                if (nodeType.arity == "2" && nodeType.operator !== null) {
                    return this.translateBinaryOp(node);
                } else if (nodeType.arity == "1" && nodeType.operator !== null) {
                    return this.translateUnaryOp(node); // should not happen since Not is the only unary operator
                } else { // default case
                    return this.primitiveToLeaf(node);
                }
        }
    }

    #translateNot(node: RawNode): NaryNodeOrLeaf {
        const child = node.children[0];
        if (isJSONPrimitive(child)) {
            return this.translateUnaryOp(node);
        }

        switch (child.nodeType) {
            case notNodeType:
                // double not
                return this.replaceLeaves(child.children[0]);
            case andNodeType:
                // De Morgan law : not (a and b) = not a or not b
                return this.replaceLeaves(
                    RawNode.of("Or", child.children.map(gr => RawNode.of("Not", [gr])))
                );
            case orNodeType:
                // De Morgan law : not (a or b) = not a and not b
                return this.replaceLeaves(
                    RawNode.of("And", child.children.map(gr => RawNode.of("Not", [gr])))
                );
            case inNodeType:
                // not a in (b, c) : a not in (b, c)
                return this.replaceLeaves(RawNode.of("NotIn", child.children));
            case notInNodeType:
                // not a not in (b, c) : a in (b, c)
                return this.replaceLeaves(RawNode.of("In", child.children));
            case eqNodeType:
                // not a == b : a != b
                return this.replaceLeaves(RawNode.of("NotEq", child.children));
            case notEqNodeType:
                // not a != b : a == b
                return this.replaceLeaves(RawNode.of("Eq", child.children));
            case ltNodeType:
                // not a < b : a >= b
                return this.replaceLeaves(RawNode.of("GtE", child.children));
            case ltENodeType:
                // not a <= b : a > b
                return this.replaceLeaves(RawNode.of("Gt", child.children));
            case gtENodeType:
                // not a >= b : a < b
                return this.replaceLeaves(RawNode.of("Lt", child.children));
            case gtNodeType:
                // not a > b : a <= b
                return this.replaceLeaves(RawNode.of("LtE", child.children));
        }
        return this.translateUnaryOp(node);
    }

    #expandInNotIn(node: RawNode, rootNodeType: NaryNodeType, cmpNodeType: BinaryNodeType): NaryNodeOrLeaf {
        const [value, container] = node.children;
        if (isJSONPrimitive(container)) {
            return this.translateBinaryOp(node);
        }

        if (container.nodeType === listNodeType) {
            if (container.children.length === 1) {
                const eqNode = new RawNode(cmpNodeType, [value, container.children[0]]);
                return this.replaceLeaves(eqNode);
            } else {
                const orNode = new RawNode(
                    rootNodeType,
                    container.children.map(v => new RawNode(cmpNodeType, [value, v]))
                );
                return this.replaceLeaves(orNode);
            }
        } else {
            return this.translateBinaryOp(node);
        }
    }

    private translateBinaryOp(node: RawNode): Leaf {
        node.assertBinary();
        const leftNode = node.children[0];
        const left = this.replaceLeaves(leftNode) as Leaf;
        let leftValue;
        if (node.hasPriorityOver(leftNode)) {
            leftValue = `(${left.value})`;
        } else {
            leftValue = left.value; // should not happen: every other operator has precedence.
        }

        let rightNode = node.children[1];
        const right = this.replaceLeaves(rightNode) as Leaf;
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

    private translateUnaryOp(node: RawNode): Leaf {
        node.assertUnary();
        let child = node.children[0];
        const inner = this.replaceLeaves(child) as Leaf;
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

    private primitiveToLeaf(node: RawNodeOrPrimitive): Leaf {
        if (node instanceof RawNode) {
            const nt = node.nodeType;
            switch (nt) {
                case nameNodeType:
                    const name = node.children[0] as string;
                    if (RESERVED_NAMES.has(name)) {
                        return {value: name, objDeps: new Set([name]), node: node};
                    }
                    return {value: name, objDeps: new Set(), node: node};
                case attrNodeType:
                    const obj = this.primitiveToLeaf(node.children[0] as any);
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
                    const leaves = node.children.map(v => this.replaceLeaves(v));
                    const values = leaves.map(leaf => (leaf as Leaf).value);
                    const deps = new Set<string>();
                    leaves.forEach(v => {
                        (v as Leaf).objDeps.forEach(dep => {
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
        } else {
            // primitive JSON
            return {value: String(node), objDeps: new Set(), node: node};
        }
    }
}

export class NodeHelper {
    /**
     * Search for users (`user.*`) and records (`rec.*` ou `newRec.*`)
     *
     * Returns two arrays `[recExpressions, userExpressions]`
     */
    findUsersAndRecs(node: FinalNodeOrLeaf): { users: Leaf[], recs: Leaf[] } {
        const users: Set<Leaf> = new Set();
        const recs: Set<Leaf> = new Set();

        function walkLeaf(leaf: Leaf) {
            if (leaf.objDeps.has("rec") || leaf.objDeps.has("newRec")) {
                recs.add(leaf);
            } else if (leaf.objDeps.has("user")) {
                users.add(leaf);
            } else if (leaf.value !== "") {
                recs.add(leaf);
            }
        }

        if (isLeaf(node)) {
            walkLeaf(node);
        } else if (node instanceof FinalNode) {
            for (const child of node.children) {
                walkLeaf(child);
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
        const usersExpression = leavesToExpression(rule.users);
        const recExpression = leavesToExpression(rule.recs);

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
        let userAttrs = this.#findUserAttrs(rulesTable);

        const tablesTable = await docApi.fetchTable("_grist_Tables");
        const columnsTable = await docApi.fetchTable("_grist_Tables_column");

        let colTypeByColIdByTableId = this.findColumnsTypes(tablesTable, columnsTable);
        const rawResources = this.readRawResources(resourceTable);
        const rawRules = this.readRawRules(rulesTable);

        return this.createLintedRules(rawResources, rawRules, colTypeByColIdByTableId, userAttrs);
    }

    #findUserAttrs(rulesTable: grist.TableData) {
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
                        return {type: "Ref", tableId: arr[1]};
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
        const resourceById = this.#buildResourcesById(rawResources);

        // Transform raw rules
        const processor = RawACLRuleProcessor.create(resourceById);
        const rules = processor.processRawRules(rawRules);
        const atomicRules = new RulesAtomizer().atomizeRules(rules);
        return [rules, atomicRules];
    }

    #buildResourcesById(rawResources: RawResource[]): Map<number, Resource> {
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

    async #generateDocument(rows: any[][]): Promise<Uint8Array<ArrayBufferLike>> {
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
        const bytes = await this.#generateDocument(rows);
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