export type JSONPrimitive = null | boolean | number | string;
export type JSONType = JSONPrimitive | JSONType[] | { [key: string]: JSONType };

export function isJSONPrimitive(jsonValue: unknown): jsonValue is JSONPrimitive {
    return jsonValue === null || typeof jsonValue === "boolean" ||
        typeof jsonValue === "number" || typeof jsonValue === "string";
}

export const compareStrings = new Intl.Collator().compare;

const NODE_TYPES = [
    "Not", "Const", "Name", "Attr", "Comment",
    "Add", "Sub", "Mult", "Div", "Mod", "Eq", "NotEq", "Lt", "LtE", "Gt", "GtE", "Is", "IsNot", "In", "NotIn",
    "And", "Or", "List",
] as const;

export type NodeTypeCode = typeof NODE_TYPES[number];

type Arity = "1"|"2"|"N"|"LN"

export class NodeType<A extends Arity = Arity> {
    code: NodeTypeCode;
    arity: A;
    priority: number;
    operator: string | null;

    private constructor(code: NodeTypeCode, arity: A, priority: number, operator: string | null = null) {
        this.code = code;
        this.arity = arity;
        this.priority = priority;
        this.operator = operator;
    }

    static unary(code: NodeTypeCode, priority: number, operator: string | null = null): UnaryNodeType {
        return new NodeType(code, "1", priority, operator) as UnaryNodeType;
    }

    static isUnary(nodeType: NodeType): nodeType is UnaryNodeType {
        return nodeType.arity == "1";
    }

    static assertUnary(nodeType: NodeType): asserts nodeType is UnaryNodeType {
        if (!NodeType.isUnary(nodeType)) {
            throw new Error(`${nodeType.code} is not binary`);
        }
    }

    static binary(code: NodeTypeCode, priority: number, operator: string | null = null): BinaryNodeType {
        return new NodeType(code, "2", priority, operator) as BinaryNodeType;
    }

    static isBinary(nodeType: NodeType): nodeType is UnaryNodeType {
        return nodeType.arity == "2";
    }

    static assertBinary(nodeType: NodeType): asserts nodeType is BinaryNodeType {
        if (!NodeType.isBinary(nodeType)) {
            throw new Error(`${nodeType.code} is not binary`);
        }
    }

    static nary(code: NodeTypeCode, priority: number, operator: string | null = null): NaryNodeType {
        return new NodeType(code, "N", priority, operator) as NaryNodeType;
    }

    static isNary(nodeType: NodeType): nodeType is UnaryNodeType {
        return nodeType.arity == "N" || nodeType.arity == "LN";
    }

    static assertNary(nodeType: NodeType): asserts nodeType is NaryNodeType {
        if (!NodeType.isNary(nodeType)) {
            throw new Error(`${nodeType.code} is not nary`);
        }
    }

    static logicalNary(code: NodeTypeCode, priority: number, operator: string | null = null): LogicalNaryNodeType {
        return new NodeType(code, "LN", priority, operator) as LogicalNaryNodeType;
    }

    static isLogicalNary(nodeType: NodeType): nodeType is UnaryNodeType {
        return nodeType.arity == "LN";
    }

    static assertLogicalNary(nodeType: NodeType): asserts nodeType is LogicalNaryNodeType {
        if (!NodeType.isLogicalNary(nodeType)) {
            throw new Error(`${nodeType.code} is not nary`);
        }
    }
}

export type UnaryNodeType = NodeType<"1">;
export type BinaryNodeType = NodeType<"2">;
export type NaryNodeType = NodeType<"N">;
export type LogicalNaryNodeType = NodeType<"LN">;

export const commentNodeType = NodeType.unary("Comment", 0);
export const constNodeType = NodeType.unary("Const", 0);
export const nameNodeType = NodeType.unary("Name", 0);
export const listNodeType = NodeType.nary("List", 0);
export const attrNodeType = NodeType.binary("Attr", 0.5);
export const modNodeType = NodeType.binary("Mod", 1, "%");
export const multNodeType = NodeType.binary("Mult", 1, "*");
export const divNodeType = NodeType.binary("Div", 1, "/");
export const addNodeType = NodeType.binary("Add", 2, "+");
export const subNodeType = NodeType.binary("Sub", 2, "-");
export const inNodeType = NodeType.binary("In", 4, "in");
export const isNodeType = NodeType.binary("Is", 4, "is");
export const notInNodeType = NodeType.binary("NotIn", 4, "not in");
export const isNotNodeType = NodeType.binary("IsNot", 4, "is not");
export const ltNodeType = NodeType.binary("Lt", 4, "<");
export const ltENodeType = NodeType.binary("LtE", 4, "<=");
export const gtNodeType = NodeType.binary("Gt", 4, ">");
export const gtENodeType = NodeType.binary("GtE", 4, ">=");
export const eqNodeType = NodeType.binary("Eq", 4, "==");
export const notEqNodeType = NodeType.binary("NotEq", 4, "!=");
export const notNodeType = NodeType.unary("Not",  10, "not");
export const andNodeType = NodeType.logicalNary("And",  20, "and");
export const orNodeType = NodeType.logicalNary("Or",  30, "or");

export const NODE_TYPE_BY_CODE: Record<NodeTypeCode, NodeType> = {
    Attr: attrNodeType,
    Comment: commentNodeType,
    Const: constNodeType,
    List: listNodeType,
    Name: nameNodeType,

    Mod: modNodeType,
    Mult: multNodeType,
    Div: divNodeType,

    Add: addNodeType,
    Sub: subNodeType,

    In: inNodeType,
    Is: isNodeType,
    NotIn: notInNodeType,
    IsNot: isNotNodeType,
    Lt: ltNodeType,
    LtE: ltENodeType,
    Gt: gtNodeType,
    GtE: gtENodeType,
    Eq: eqNodeType,
    NotEq: notEqNodeType,

    Not: notNodeType,

    And: andNodeType,

    Or: orNodeType,
};

export function isNodeTypeCode(s: unknown): s is NodeTypeCode {
    return typeof s === "string" && (NODE_TYPES as readonly string[]).includes(s);
}

/** Raw node */
export class RawNode<T extends NodeType = NodeType> {
    nodeType: T;
    children: Array<RawNodeOrPrimitive>;

    constructor(nodeType: T, children: Array<RawNodeOrPrimitive>) {
        this.nodeType = nodeType;
        this.children = children;
    }

    static ofCode(code: NodeTypeCode, children: Array<RawNodeOrPrimitive>): RawUnaryNode | RawBinaryNode | RawNaryNode {
        const nodeType = NODE_TYPE_BY_CODE[code];
        return RawNode.ofType(nodeType, children);
    }

    static ofType(nodeType: NodeType, children: Array<RawNodeOrPrimitive>): RawUnaryNode | RawBinaryNode | RawNaryNode {
        switch (nodeType.arity) {
            case "1":
                if (children.length !== 1) {
                    throw new Error(`${nodeType.code} expects 1 child`);
                }
                return new RawNode(nodeType, children) as RawUnaryNode;
            case "2":
                if (children.length !== 2) {
                    throw new Error(`${nodeType.code} expects 2 children`);
                }
                return new RawNode(nodeType, children) as RawBinaryNode;
            default:
                return new RawNode(nodeType, children) as RawNaryNode;
        }
    }

    static unary(nodeType: UnaryNodeType, children: RawNodeOrPrimitive[]): RawUnaryNode {
        if (children.length !== 1) {
            throw new Error(`${nodeType.code} expects 1 child`);
        }
        return new RawNode<UnaryNodeType>(nodeType, children) as RawUnaryNode;
    }

    static isUnary(node: RawNode): node is RawUnaryNode {
        return NodeType.isUnary(node.nodeType) && node.children.length === 1;
    }

    static assertUnary(node: RawNode): asserts node is RawUnaryNode {
        if (!RawNode.isUnary(node)) {
            throw new Error(`${node.nodeType.code} node must have exactly one child`);
        }
    }

    static binary(nodeType: BinaryNodeType, children: RawNodeOrPrimitive[]): RawBinaryNode {
        if (children.length !== 2) {
            throw new Error(`${nodeType.code} expects 2 children`);
        }
        return new RawNode<BinaryNodeType>(nodeType, children) as RawBinaryNode;
    }

    static isBinary(node: RawNode): node is RawBinaryNode {
        return NodeType.isBinary(node.nodeType) && node.children.length === 2;
    }

    static assertBinary(node: RawNode): asserts node is RawBinaryNode {
        if (!RawNode.isBinary(node)) {
            throw new Error(`${node.nodeType.code} node must have exactly two children`);
        }
    }

    static nary(nodeType: NaryNodeType, children: RawNodeOrPrimitive[]): RawNaryNode {
        return new RawNode<NaryNodeType>(nodeType, children) as RawNaryNode;
    }

    static isNary(node: RawNode): node is RawNaryNode {
        return NodeType.isNary(node.nodeType);
    }

    static assertNary(node: RawNode): asserts node is RawNaryNode {
        if (!RawNode.isNary(node)) {
            throw new Error(`${node.nodeType.code} node should be nary`);
        }
    }

    static logicalNary(nodeType: LogicalNaryNodeType, children: RawNodeOrPrimitive[]): RawLogicalNaryNode {
        return new RawNode<LogicalNaryNodeType>(nodeType, children) as RawLogicalNaryNode;
    }

    static isLogicalNary(node: RawNode): node is RawNaryNode {
        return NodeType.isLogicalNary(node.nodeType);
    }

    static assertLogicalNary(node: RawNode): asserts node is RawLogicalNaryNode {
        if (!RawNode.isLogicalNary(node)) {
            throw new Error(`${node.nodeType.code} node should be or/and`);
        }
    }

    hasPriorityOver(child: RawNodeOrPrimitive): boolean {
        if (isJSONPrimitive(child)) {
            return false;
        } else {
            return this.nodeType.priority < child.nodeType.priority;
        }
    }

    static isValue(node: RawNodeOrPrimitive): boolean {
        const types: NodeType[] = [nameNodeType, attrNodeType, constNodeType, commentNodeType, listNodeType];
        return (
            isJSONPrimitive(node)
            || types.includes(node.nodeType)
        );
    }
}

// parsed and checked
export type RawUnaryNode = RawNode<UnaryNodeType> & {
    children: [RawNodeOrPrimitive];
};

export type RawBinaryNode = RawNode<BinaryNodeType> & {
    children: [RawNodeOrPrimitive, RawNodeOrPrimitive];
}

export type RawNaryNode = RawNode<NaryNodeType>;
export type RawLogicalNaryNode = RawNode<LogicalNaryNodeType>;

export type AnyRawNode = RawUnaryNode | RawBinaryNode | RawNaryNode | RawLogicalNaryNode;
export type RawNodeOrPrimitive = AnyRawNode | JSONPrimitive;


/** GAR Node */
export class LogicalNaryNode {
    nodeType: LogicalNaryNodeType;
    children: Array<LogicalNaryNodeOrAtomicCondition>;

    constructor(nodeType: LogicalNaryNodeType, children: Array<LogicalNaryNodeOrAtomicCondition>) {
        this.nodeType = nodeType;
        this.children = children;
    }
}

/** Everything that is not a And/Or/Not node */
export interface AtomicCondition {
    value: string;
    objDeps: Set<string>;
    node: RawNodeOrPrimitive; // the underlying node
}

export function isAtomicCondition(node: LogicalNaryNodeOrAtomicCondition | FinalNodeOrAtomicCondition): node is AtomicCondition {
    return "value" in node;
} // https://github.com/gristlabs/grist-core/blob/main/sandbox/grist/predicate_formula.py#L18

export function atomicConditionsToExpression(atomicConditions: AtomicCondition[]): string {
    if (atomicConditions.length > 0) {
        return atomicConditions.map((atomicCondition) => atomicCondition.value).join(" and ");
    } else {
        return "*";
    }
}

export type LogicalNaryNodeOrAtomicCondition = LogicalNaryNode | AtomicCondition;

/** After an expand / reduce + a split of or */
export class FinalNode {
    children: AtomicCondition[];

    constructor(children: AtomicCondition[]) {
        this.children = children;
    }
}


export type FinalNodeOrAtomicCondition = FinalNode | AtomicCondition;

export function asFinal(node: LogicalNaryNode | FinalNode | AtomicCondition): FinalNodeOrAtomicCondition {
    if (isAtomicCondition(node) || node instanceof FinalNode) {
        return node;
    } else if (node.nodeType === andNodeType && node.children.every((c) => isAtomicCondition(c))) {
        return new FinalNode(node.children);
    } else {
        const children = node.children.map(c => isAtomicCondition(c) ? "A": "non A");
        throw new Error(`Should be final or atomic condition: ${node.nodeType.code} (${children})`);
    }
}


export class OneColResource {
    tableId: string;
    colId: string;

    constructor(tableId: string, colId: string) {
        this.tableId = tableId;
        this.colId = colId;
    }

    static compareTable(a: string, b: string): number {
        return this.#compare(a, b);
    }

    static compareCol(a: string, b: string): number {
        return this.#compare(a, b);
    }

    static #compare(a: string, b: string): number {
        if (a === b) {
            return 0;
        }
        if (b === "*") {  // "*" is always greatest, so a < b
            return -1;
        }
        if (a === "*") {   // "*" is always greatest, so a > b
            return 1;
        }
        return a < b ? -1 : 1;
    }
}

export type CrudLitteral = "C" | "R" | "U" | "D" | "S";

export function isCrudLitteral(ch: string): ch is CrudLitteral {
    return ["C", "R", "U", "D", "S"].includes(ch);
}

export function cmpCrudLitteral(c1: CrudLitteral, c2: CrudLitteral) {
    return "CRUDS".indexOf(c1) - "CRUDS".indexOf(c2);
}

export class Permission {
    private static pool = new Map<CrudLitteral, Map<boolean, Permission>>();
    readonly code: CrudLitteral;
    readonly value: boolean;

    private constructor(code: CrudLitteral, value: boolean) {
        this.code = code;
        this.value = value;
    }

    static of(code: CrudLitteral, value: boolean): Permission {
        let instanceByValue = this.pool.get(code);
        if (instanceByValue === undefined) {
            instanceByValue = new Map<boolean, Permission>();
            this.pool.set(code, instanceByValue);
        }

        let instance = instanceByValue.get(value);
        if (instance === undefined) {
            instance = new Permission(code, value);
            instanceByValue.set(value, instance);
        }
        return instance;
    }

    static cmp(p1: Permission, p2: Permission) {
        const compareBooleans = (a: boolean, b: boolean) => Number(a) - Number(b);
        let c = compareStrings(p1.code, p2.code);
        if (c == 0) {
            return compareBooleans(p1.value, p2.value);
        } else {
            return c;
        }
    }

    static summary(permissions: Set<Permission>) {
        const valueByCode = new Map<string, boolean>();
        permissions.forEach(p => {
            valueByCode.set(p.code, p.value);
        });

        const L = [];
        for (const ch of ["C", "R", "U", "D", "S"]) {
            const v = valueByCode.get(ch);
            if (v === undefined) {
                L.push("__");
            } else {
                L.push(v ? "+" : "-");
                L.push(ch);
            }
        }
        return L.join("");
    }
}


function cmpAtomicConditions(atomicConditions1: AtomicCondition[], atomicConditions2: AtomicCondition[]) {
    for (const [index, atomic1] of atomicConditions1.entries()) {
       if (index >= atomicConditions2.length) {
           return -1;
       }
       const atomic2 = atomicConditions2[index];
       const cmp = compareStrings(atomic1.value, atomic2.value);
       if (cmp != 0) {
           return cmp;
       }
    }
    return atomicConditions2.length - atomicConditions1.length;
}

/** Represents an atomic rule */
export class AtomicRule {
    users: AtomicCondition[];
    permission: Permission;
    resource: OneColResource;
    recs: AtomicCondition[];
    parentRule: ACLRule;
    lintResults: Set<LintResult>; // TODO : keep separate from parent linterCodes

    constructor(
        users: AtomicCondition[], permission: Permission, resource: OneColResource, recs: AtomicCondition[],
        parentRule: ACLRule, lintResults: Set<LintResult> = new Set()
    ) {
        this.users = users;
        this.recs = recs;
        this.resource = resource;
        this.permission = permission;
        this.parentRule = parentRule;
        this.lintResults = lintResults;
    }

    get memo(): string {
        return this.parentRule.memo;
    }

    get rulePos(): number {
        return this.parentRule.rulePos;
    }

    get recsValue(): string {
        return atomicConditionsToExpression(this.recs);
    }

    get usersValue(): string {
        return atomicConditionsToExpression(this.users);
    }

    get tableId(): string {
        return this.resource.tableId;
    }

    get colId(): string {
        return this.resource.colId;
    }

    static compare(a: AtomicRule, b: AtomicRule): number {
        const cmpTable = OneColResource.compareTable(a.resource.tableId, b.resource.tableId);
        if (cmpTable !== 0) {
            return cmpTable;
        }

        const cmpCol = OneColResource.compareCol(a.resource.colId, b.resource.colId);
        if (cmpCol !== 0) {
            return cmpCol;
        }

        const cmpPos = a.rulePos - b.rulePos;
        if (cmpPos !== 0) {
            return cmpPos;
        }

        const cmpUser = cmpAtomicConditions(a.users, b.users);
        if (cmpUser !== 0) {
            return cmpUser;
        }

        return cmpCrudLitteral(a.permission.code, b.permission.code);
    }

    hasSameUsers(other: AtomicRule): boolean {
        return this.users.length === other.users.length && this.users.every((u, i) => u.value === other.users[i].value);
    }

    hasSameRecs(other: AtomicRule): boolean {
        return this.recs.length === other.recs.length && this.recs.every((u, i) => u.value === other.recs[i].value);
    }

    get sortedLintCodes(): string[] {
        return [...new Set([...this.lintResults].map((r) => r.code))].sort(compareStrings);
    }

    get sortedLintResults(): LintResult[] {
        return [...this.lintResults].sort(LintResult.cmpResults);
    }
}

export const ALLOWED = "✅";
export const FORBIDDEN = "❌";

/** Represents a Grist rule */
export class ACLRule {
    resource: Resource;
    node: LogicalNaryNodeOrAtomicCondition;
    permissions: Set<Permission>;
    memo: string;
    rulePos: number;
    aclFormula: string;
    lintResults: Set<LintResult>;

    constructor(resource: Resource, node: LogicalNaryNodeOrAtomicCondition, permissions: Set<Permission>, memo: string, rulePos: number, aclFormula: string, lintResults: Set<LintResult> = new Set()) {
        this.resource = resource;
        this.node = node;
        this.permissions = permissions;
        this.memo = memo;
        this.rulePos = rulePos;
        this.aclFormula = aclFormula;
        this.lintResults = lintResults;
    }

    summary(): string {
        return `${this.resource.summary()}/${this.aclFormula}/${Permission.summary(this.permissions)}`;
    }

    get sortedLintCodes(): string[] {
        return [...new Set([...this.lintResults].map((r) => r.code))].sort(compareStrings);
    }
}


export class Resource {
    tableId: string;
    colIds: string[];

    constructor(tableId: string, colIds: string[]) {
        this.tableId = tableId;
        this.colIds = colIds;
    }

    summary(): string {
        return `${this.tableId}[${this.colIds.join("|")}]`;
    }
}

export class LintResult {
    lint: Lint;
    vars?: object;

    constructor(lint: Lint, vars?: object) {
        this.lint = lint;
        this.vars = vars;
    }

    get code(): string {
        return this.lint.code;
    }

    get message(): string {
        let text = this.lint.messageTemplate;
        if (this.vars) {
            for (const [k, v] of Object.entries(this.vars)) {
                text = text.replaceAll(`{{${k}}}`, String(v));
            }
        }
        return text;
    }

    static cmpResults(a: LintResult, b: LintResult): number {
        const cmpCode = compareStrings(a.code, b.code);
        if (cmpCode != 0) {
            return cmpCode;
        }
        const a_keys = a.vars === undefined ? [] : Object.keys(a.vars);
        const b_keys = b.vars === undefined ? [] : Object.keys(b.vars);
        for (const [i, k] of a_keys.entries()) {
            const cmpVar = compareStrings(k, b_keys[i]);
            if (cmpVar !== 0) {
                return cmpVar;
            }
        }
        return 0
    }
}

export interface Lint {
    code: string;
    level: "info" | "warning" | "severe";
    messageTemplate: string;
}

export function getOrDefault<K, V>(m: Map<K, V>, key: K, create: (k: K) => V): V {
    let value = m.get(key);
    if (value === undefined) {
        value = create(key);
        m.set(key, value);
    }
    return value;
}

export function assertNever(value: never): never {
    throw new Error(`Unhandled discriminated union member: ${JSON.stringify(value)}`);
}

export function rawAttr(obj: string, ...cols: string[]): RawBinaryNode {
    let nameNode: RawUnaryNode = RawNode.unary(nameNodeType, [obj]);
    let attrNode: RawBinaryNode = RawNode.binary(attrNodeType, [nameNode, cols[0]]);
    for (const col of cols.slice(1)) {
        attrNode = RawNode.binary(attrNodeType, [attrNode, col]);
    }
    return attrNode;
}

export function rawConst(v: JSONPrimitive): RawUnaryNode {
    return RawNode.unary(constNodeType, [v]);
}

export function rawName(v: JSONPrimitive): RawUnaryNode {
    return RawNode.unary(nameNodeType, [v])
}