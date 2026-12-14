import { PageHeader } from '../../components/Content.jsx'

export default function UsersPage({ rows, currentUser, onRoleChange }) {
    return <><PageHeader title="Users & roles" description="Review workspace access. Only the owner can change member roles." /><div className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Access</th></tr></thead><tbody>{rows.map((member) => <tr key={member.id}><td className="strong-cell">{member.display_name}</td><td>{member.email}</td><td>{member.role === 'owner' || currentUser.role !== 'owner' ? <span className="status">{member.role}</span> : <select className="role-select" value={member.role} onChange={(event) => onRoleChange(member, event.target.value)}><option value="admin">Admin</option><option value="accountant">Accountant</option><option value="staff">Staff</option></select>}</td><td>{member.role === 'owner' ? 'Workspace owner' : 'Workspace member'}</td></tr>)}</tbody></table></div></div></>
}


