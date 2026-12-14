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
    ALLOWED,
    AtomicRule,
    CrudLitteral,
    FinalNodeOrLeaf, FORBIDDEN,
    isCrudLitteral,
    isLeaf,
    isNodeType,
    JSONPrimitive,
    JSONType,
    Leaf,
    LinterCode,
    NaryNode,
    NaryNodeOrLeaf,
    NodeType,
    OneColResource,
    Permission,
    RawNode,
    RawNodeOrPrimitive
} from "./garules-common";


function isJSONPrimitive(jsonValue: unknown): jsonValue is JSONPrimitive {
    return jsonValue === null || typeof jsonValue === "boolean" ||
        typeof jsonValue === "number" || typeof jsonValue === "string";
}

/** straight from the table */
export interface RawACLRule {
    resource: number;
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


/** Represents a Grist rule */
export class ACLRule {
    resource: Resource;
    node: NaryNodeOrLeaf;
    permissions: Set<Permission>;
    memo: string;
    pos: number;
    linterCodes: LinterCode[];

    constructor(resource: Resource, node: NaryNodeOrLeaf, permissions: Set<Permission>, memo: string, pos: number, linterCodes: LinterCode[] = []) {
        this.resource = resource;
        this.node = node;
        this.permissions = permissions;
        this.memo = memo;
        this.pos = pos;
        this.linterCodes = linterCodes;
    }
}


export class Resource {
    tableId: string;
    colIds: string[];

    constructor(tableId: string, colIds: string[]) {
        this.tableId = tableId;
        this.colIds = colIds;
    }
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
    new ACLRule(
        new Resource("*", ["*"]),
        {value: "user.Access == OWNER", objDeps: new Set(["user"]), node: new RawNode(
            "Eq", [new RawNode("Attr", [new RawNode("Name", ["user"]), "Access"]), new RawNode("Name", ["OWNER"])]
            )
        },
        parseACLPermissionsText("+CRUD"),
        "fixed default rules (OWNER)",
        DEFAULT_POS
    ),
    new ACLRule(
        new Resource("*", ["*"]),
        {value: "user.Access == EDITOR", objDeps: new Set(["user"]), node: new RawNode("Eq", [])},
        parseACLPermissionsText("+CRUD"),
        "fixed default rules (EDITOR)",
        DEFAULT_POS
    ),
    new ACLRule(
        new Resource("*", ["*"]),
        {value: "user.Access == VIEWER", objDeps: new Set(["user"]), node: new RawNode("Eq", [])},
        parseACLPermissionsText("+R-CUD"),
        "fixed default rules (VIEWER)",
        DEFAULT_POS
    ),
    new ACLRule(
        new Resource("*", ["*"]),
        {value: "*", objDeps: new Set(), node: new RawNode("Eq", [])},
        parseACLPermissionsText("-CRUD"),
        "fixed default rules (all)",
        DEFAULT_POS
    ),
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
            if (!isNodeType(nodeType)) {
                throw new Error(`Invalid node type: ${nodeType}`);
            }
            return new RawNode(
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

        if (nodeType === "Or") {
            const expandedChildren = node.children.map(c => this.expand(c));
            return new NaryNode("Or", expandedChildren);
        }
        if (nodeType === "And") {
            const expandedChildren = node.children.map(c => this.expand(c));
            let tracks: NaryNode[] = [new NaryNode("And", [])];
            for (const child of expandedChildren) {
                if (isLeaf(child)) {
                    tracks.forEach(t => (t.children).push(child));
                } else if (child.nodeType === "Or") {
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
                return new NaryNode("Or", tracks);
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

        if (nodeType === "Or") {
            const reducedChildren = node.children.map(c => this.reduce(c));
            const newChildren: Array<NaryNodeOrLeaf> = [];
            for (const child of reducedChildren) {
                if (isLeaf(child)) {
                    newChildren.push(child);
                } else if (child.nodeType === "Or") {
                    newChildren.push(...child.children);
                } else {
                    newChildren.push(child);
                }
            }
            return new NaryNode("Or", newChildren);
        }

        if (nodeType === "And") {
            const reducedChildren = node.children.map(c => this.reduce(c));
            const newChildren: Array<NaryNodeOrLeaf> = [];
            for (const child of reducedChildren) {
                if (isLeaf(child)) {
                    newChildren.push(child);
                } else if (child.nodeType === "And") {
                    newChildren.push(...child.children);
                } else {
                    newChildren.push(child);
                }
            }
            return new NaryNode("And", newChildren);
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
        const memo = rawRule.memo;
        const pos = rawRule.rulePos;

        return new ACLRule(resource, finalNode, permissions, memo, pos);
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
        const finalNode = aclRule.node;
        if (finalNode instanceof NaryNode && finalNode.nodeType === "Or") {
            // each node Or is split into several rules
            const result: AtomicRule[] = [];
            for (const child of finalNode.children) {
                result.push(...this.#toAtomic(aclRule, child as FinalNodeOrLeaf));
            }
            return result;
        } else {
            if (isLeaf(finalNode) || (finalNode instanceof NaryNode && finalNode.nodeType === "And")) {
                return this.#toAtomic(aclRule, finalNode as unknown as FinalNodeOrLeaf);
            } else {
                throw new Error(`${finalNode}`);
            }
        }
    }

    #toAtomic(aclRule: ACLRule, node: FinalNodeOrLeaf): AtomicRule[] {
        const helper = new NodeHelper();
        let {users, recs} = helper.findUsersAndRecs(node);

        const result: AtomicRule[] = [];
        for (const colId of aclRule.resource.colIds) {
            const resource = new OneColResource(aclRule.resource.tableId, colId);
            for (const permission of [...aclRule.permissions].sort(Permission.cmp)) {
                result.push(new AtomicRule(users, permission, resource, recs, aclRule.memo, aclRule.pos, [...aclRule.linterCodes]));
            }
        }
        return result;
    }
}

export class LeafTranslator {
    /** Translates RawNode to Node */
    private static readonly BINOP_BY_NODE_TYPE: Record<string, string> = {
        Add: "+", Sub: "-", Mult: "*", Div: "/", Mod: "%",
        Eq: "==", NotEq: "!=", Lt: "<", LtE: "<=", Gt: ">", GtE: ">=",
        Is: "is", IsNot: "is not", In: "in", NotIn: "not in",
    };

    private static readonly UNOP_BY_NODE_TYPE: Record<string, string> = {
        Not: "not",
    };

    replaceLeaves(node: RawNodeOrPrimitive): NaryNodeOrLeaf {
        if (isJSONPrimitive(node)) {
            // JSON primitive (null, bool, number, string)
            return this.primitiveToLeaf(node);
        }

        const nodeType = node.nodeType;
        switch (nodeType) {
            case "Or":
            case "And":
                return new NaryNode(
                    nodeType,
                    node.children.map(c => this.replaceLeaves(c))
                );

            case "Not":
                return this.#translateNot(node);

            case "In":
                return this.#expandInNotIn(node, "Or", "Eq");

            case "NotIn":
                return this.#expandInNotIn(node, "And", "NotEq");

            default:
                if (LeafTranslator.BINOP_BY_NODE_TYPE[nodeType]) {
                    return this.translateBinaryOp(node);
                } else if (LeafTranslator.UNOP_BY_NODE_TYPE[nodeType]) {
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
            case "Not":
                // double not
                return this.replaceLeaves(child.children[0]);
            case "And":
                // De Morgan law : not (a and b) = not a or not b
                return this.replaceLeaves(
                    new RawNode("Or", child.children.map(gr => new RawNode("Not", [gr])))
                );
            case "Or":
                // De Morgan law : not (a or b) = not a and not b
                return this.replaceLeaves(
                    new RawNode("And", child.children.map(gr => new RawNode("Not", [gr])))
                );
            case "In":
                // not a in (b, c) : a not in (b, c)
                return this.replaceLeaves(new RawNode("NotIn", child.children));
            case "NotIn":
                // not a not in (b, c) : a in (b, c)
                return this.replaceLeaves(new RawNode("In", child.children));
            case "Eq":
                // not a == b : a != b
                return this.replaceLeaves(new RawNode("NotEq", child.children));
            case "NotEq":
                // not a != b : a == b
                return this.replaceLeaves(new RawNode("Eq", child.children));
            case "Lt":
                // not a < b : a >= b
                return this.replaceLeaves(new RawNode("GtE", child.children));
            case "LtE":
                // not a <= b : a > b
                return this.replaceLeaves(new RawNode("Gt", child.children));
            case "GtE":
                // not a >= b : a < b
                return this.replaceLeaves(new RawNode("Lt", child.children));
            case "Gt":
                // not a > b : a <= b
                return this.replaceLeaves(new RawNode("LtE", child.children));
        }
        return this.translateUnaryOp(node);
    }

    #expandInNotIn(node: RawNode, rootNodeType: NodeType, cmpNodeType: NodeType): NaryNodeOrLeaf {
        const [value, container] = node.children;
        if (isJSONPrimitive(container)) {
            return this.translateBinaryOp(node);
        }

        if (container.nodeType === "List") {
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
        const left = this.replaceLeaves(node.children[0]) as Leaf;
        const right = this.replaceLeaves(node.children[1]) as Leaf;
        const operator = LeafTranslator.BINOP_BY_NODE_TYPE[node.nodeType];
        return {
            value: `${left.value} ${operator} ${right.value}`,
            objDeps: new Set([...left.objDeps, ...right.objDeps]),
            node: node,
        };
    }

    private translateUnaryOp(node: RawNode): Leaf {
        node.assertUnary();
        let child = node.children[0];
        const inner = this.replaceLeaves(child) as Leaf;
        const operator = LeafTranslator.UNOP_BY_NODE_TYPE[node.nodeType];
        let value;
        if (this.hasPriorityOverNot(child)) {
            value = `${operator} ${inner.value}`;
        } else {
            value = `${operator} (${inner.value})`; // should not happen: every other operator has precedence.
        }
        return {
            value: value,
            objDeps: new Set(inner.objDeps),
            node: node,
        };
    }

    private primitiveToLeaf(node: RawNodeOrPrimitive): Leaf {
        if (node instanceof RawNode) {
            const nt = node.nodeType;
            if (nt === "Name") {
                const name = node.children[0] as string;
                if (RESERVED_NAMES.has(name)) {
                    return {value: name, objDeps: new Set([name]), node: node};
                }
                return {value: name, objDeps: new Set(), node: node};
            }
            if (nt === "Attr") {
                const obj = this.primitiveToLeaf(node.children[0] as any);
                const attr = node.children[1] as string;
                return {
                    value: `${obj.value}.${attr}`,
                    objDeps: new Set(obj.objDeps),
                    node: node,
                };
            }
            if (nt === "Const") {
                const constVal = node.children[0] as JSONPrimitive;
                return {value: JSON.stringify(constVal), objDeps: new Set(), node: node};
            }
            // fallback
            return {value: `err${JSON.stringify(node)}`, objDeps: new Set(), node: node};
        } else {
            // primitive JSON
            return {value: String(node), objDeps: new Set(), node: node};
        }
    }

    private hasPriorityOverNot(child: RawNodeOrPrimitive) {
        if (isJSONPrimitive(child)) {
            return true;
        }
        // https://docs.python.org/3/reference/expressions.html#operator-precedence
        return !(["Or", "And"].includes(child.nodeType));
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
        } else {
            for (const child of node.children) {
                walkLeaf(child);
            }
        }
        return {users: Array.from(users).sort(), recs: Array.from(recs).sort()};
    }
}

export class RulesLinter {
    lintRulesInPlace(rules: ACLRule[]) {
        for (const rule of rules) {
            this.lintRuleInPlace(rule);
        }
    }

    lintRuleInPlace(rule: ACLRule) {
        if (rule.memo === "") {
            rule.linterCodes.push("ACL001"); // missing memo
        }
    }

    lintAtomicRulesInPlace(rules: AtomicRule[]) {
        for (const rule of rules) {
            this.lintAtomicRuleInPlace(rule);
        }

        // complex linter
        if (rules.length === 0) {
            return;
        }

        function getOrDefault<K, V>(m: Map<K, V>, key: K, create: (k: K) => V): V {
            let value = m.get(key);
            if (value === undefined) {
                value = create(key);
                m.set(key, value);
            }
            return value;
        }

        // split into buckets
        const atomicRulesByColIdByTableIdByCRUD = new Map<CrudLitteral, Map<string, Map<string, AtomicRule[]>>>();
        rules.forEach(rule => {
            let atomicRulesByColIdByTableId: Map<string, Map<string, AtomicRule[]>> = getOrDefault(atomicRulesByColIdByTableIdByCRUD, rule.permission.code, (_) => new Map());
            if (rule.resource.tableId === "*") {
                let _atomicRulesByColId: Map<string, AtomicRule[]> = getOrDefault(atomicRulesByColIdByTableId, "*", (_) => new Map());
                for (let atomicRulesByColId of atomicRulesByColIdByTableId.values()) {
                    let _atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, "*", (_) => []);
                    for (let atomicRules of atomicRulesByColId.values()) {
                        atomicRules.push(rule);
                    }
                }
            } else {
                let atomicRulesByColId: Map<string, AtomicRule[]> = getOrDefault(atomicRulesByColIdByTableId, rule.resource.tableId, (_) => new Map());
                if (rule.resource.colId === "*") {
                    let _atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, rule.resource.colId, (_) => []);
                    for (let atomicRules of atomicRulesByColId.values()) {
                        atomicRules.push(rule);
                    }
                } else {
                    let atomicRules: AtomicRule[] = getOrDefault(atomicRulesByColId, rule.resource.colId, (_) => []);
                    atomicRules.push(rule);
                }
            }
        });

        const buckets = new Array<AtomicRule[]>();
        for (const atomicRulesByColIdByTableId of atomicRulesByColIdByTableIdByCRUD.values()) {
            for (const atomicRulesByColId of atomicRulesByColIdByTableId.values()) {
                for (const atomicRules of atomicRulesByColId.values()) {
                    buckets.push(atomicRules);
                }
            }
        }

        let i = 0;
        for (const bucket of buckets) {
            i = i + 1;
            for (const [curIndex, curRule] of bucket.entries()) {
                // always look below
                for (const otherRule of bucket.slice(curIndex + 1)) {
                    let sameResource = otherRule.resource.tableId === curRule.resource.tableId && otherRule.resource.colId === curRule.resource.colId;
                    let sameUsers = otherRule.users.map(u => u.value) === curRule.users.map(u => u.value);
                    let sameRecs = otherRule.recs.map(r => r.value) === curRule.recs.map(r => r.value);

                    if (otherRule.permission.value === curRule.permission.value) {
                        if (sameUsers && sameRecs) {
                            if (sameResource) {
                                // this is basically the same rule!
                                otherRule.linterCodes.push("ACL206");
                                // same permission: this does not stop the investigation.
                            } else {
                                // different resource: look to what has changed
                                // is it more generic?
                                if (otherRule.resource.colId === "*" && curRule.resource.colId !== "*") {
                                    // more generic column
                                    curRule.linterCodes.push("ACL205");
                                    // we found what we were looking for
                                    break;
                                }
                                if (otherRule.resource.tableId === "*" && curRule.resource.tableId !== "*") {
                                    // more generic table
                                    curRule.linterCodes.push("ACL204");
                                    // we found what we were looking for
                                    break;
                                }
                                // same permission, different resource: this does not stop the investigation.
                            }
                        } else if (otherRule.users.length === 0 && sameRecs) {
                            // noting new
                        } else {
                            // same permission: this does not stop the investigation.
                        }
                    } else {
                        if (sameResource) {
                            if (sameUsers && sameRecs) {
                                // this is basically the same rule with an opposite permission!
                                otherRule.linterCodes.push("ACL207");
                                break;
                            } else {
                                // we're talking about the same table/column
                                // we don't know if users/recs are the same (we can't check it)
                                // be serious, just break
                                break;
                            }
                        } else {
                            // we're talking about a different table/column
                            // just continue the journey
                        }
                    }
                }
            }
        }
    }

    lintAtomicRuleInPlace(rule: AtomicRule) {
        const users = rule.users;
        if (users.length === 0 && rule.permission.value) {
            rule.linterCodes.push("ACL201");
        }
        switch (rule.permission.code) {
            case "C":
                if (rule.recs.some((r) => r.objDeps.has("rec"))) {
                    rule.linterCodes.push("ACL101");
                }
                break;
            case "R":
                if (rule.recs.some((r) => r.objDeps.has("newRec"))) {
                    rule.linterCodes.push("ACL201");
                }
                break;
            case "U":
                if (rule.recs.some((r) => r.objDeps.has("newRec")) && !rule.recs.some((r) => r.objDeps.has("rec"))) {
                    rule.linterCodes.push("ACL203");
                }
                break;
            case "D":
                if (rule.recs.some((r) => r.objDeps.has("newRec"))) {
                    rule.linterCodes.push("ACL201");
                }
                break;
        }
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
        const usersExpression = RowsFactory.toExpression(rule.users);
        const recExpression = RowsFactory.toExpression(rule.recs);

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
            rule.linterCodes.join(" ")
        ];
    }

    static toExpression(leaves: Leaf[]) {
        if (leaves.length > 0) {
            return leaves.map((leaf) => leaf.value).join(" and ");
        } else {
            return "*";
        }
    }
}

export class RulesFactory {
    async createAtomicRules(docApi: grist.GristDocAPI): Promise<AtomicRule[]> {
        const rawResources = await this.readRawResources(docApi);
        const rawRules = await this.readRawRules(docApi);
        return this.createRules(rawResources, rawRules);
    }

    async readRawResources(docApi: grist.GristDocAPI) {
        const resourceTable = await docApi.fetchTable("_grist_ACLResources");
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

    async readRawRules(docApi: grist.GristDocAPI) {
        const rulesTable = await docApi.fetchTable("_grist_ACLRules");
        const rawRules: RawACLRule[] = [];
        rulesTable.id.forEach((_id: number, index: number) => {
            const jsonText = rulesTable.aclFormulaParsed[index] as string;
            let json;
            if (jsonText !== "") {
                json = JSON.parse(jsonText);
            } else {
                json = ""
            }
            const rawRule = {
                resource: rulesTable.resource[index] as number,
                aclFormulaParsed: json,
                permissionsText: rulesTable.permissionsText[index] as string,
                memo: rulesTable.memo[index] as string,
                rulePos: rulesTable.rulePos[index] as number,
            };
            rawRules.push(rawRule);
        });
        return rawRules;
    }

    createRules(rawResources: RawResource[], rawRules: RawACLRule[]) {
        const resourceById = this.#buildResourcesById(rawResources);

        // Transform raw rules
        const processor = RawACLRuleProcessor.create(resourceById);

        const linter = new RulesLinter();
        const rules = processor.processRawRules(rawRules);
        linter.lintRulesInPlace(rules);

        const atomicRules = new RulesAtomizer().atomizeRules(rules);
        linter.lintAtomicRulesInPlace(atomicRules);
        return atomicRules;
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