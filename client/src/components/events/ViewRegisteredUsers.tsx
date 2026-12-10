import Modal from '../common/Modal';
import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Event } from '../../types/event';
import { eventsApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { formatUTCToLocal } from '../../utils/date';
import { downloadCsv } from '../../utils/download';
import ConfirmDialog from '../common/ConfirmDialog';

interface RegisteredUser {
  id: number;
  name: string;
  email: string;
  first_name: string;
  last_name: string;
  birthday: string | null;
  age: number;
  gender: string | null;
  phone: string;
  registration_date: string | null;
  check_in_date: string | null;
  status: string;
}

interface ViewRegisteredUsersProps {
  open: boolean;
  event: Event | null;
  onClose: () => void;
}

const ViewRegisteredUsers = ({ open, event, onClose }: ViewRegisteredUsersProps) => {
  const { user, isAdmin, isOrganizer } = useAuth();
  const [registeredUsers, setRegisteredUsers] = useState<RegisteredUser[]>([]);
  const [filteredRegisteredUsers, setFilteredRegisteredUsers] = useState<RegisteredUser[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAllUsers, setShowAllUsers] = useState(true);
  const [showCheckedInUsers, setShowCheckedInUsers] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [checkingInUserId, setCheckingInUserId] = useState<number | null>(null);
  const [userToCheckIn, setUserToCheckIn] = useState<RegisteredUser | null>(null);

  const canExport = isAdmin() || (isOrganizer() && !!event && Number(event.creator_id) === Number(user?.id));
  const canManage = isAdmin() || isOrganizer();

  const isMobile = window.innerWidth < 576;

  const loadRegisteredUsers = async (currentEvent: Event) => {
    const response = await eventsApi.getEventAttendees(currentEvent.id.toString());
    const sortedData = [...response.data].sort((a, b) => {
      if (!a.registration_date) return -1;
      if (!b.registration_date) return 1;
      return new Date(b.registration_date).getTime() - new Date(a.registration_date).getTime();
    });

    setRegisteredUsers(sortedData);
    setFilteredRegisteredUsers(sortedData);
  };

  const formatTableDateTime = (utcDateString: string) => {
    const date = new Date(utcDateString);
    if (Number.isNaN(date.getTime())) return 'Invalid date';

    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  useEffect(() => {
    if (!open || !event) return;

    const fetchRegisteredUsers = async () => {
      try {
        setSearchTerm('');
        setShowCheckedInUsers(false);
        setErrorMessage(null);

        await loadRegisteredUsers(event);
      } catch (error: any) {
        setErrorMessage(error.message || 'Failed to fetch registered users');
      }
    };

    fetchRegisteredUsers();
  }, [open, event]);

  const handleSearchChange = (searchEvent: ChangeEvent<HTMLInputElement>) => {
    const value = searchEvent.target.value;
    setSearchTerm(value);

    if (!value || value.trim() === '') {
      setFilteredRegisteredUsers([...registeredUsers]);
      return;
    }

    const searchWords = value
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .filter((word) => word.length > 0);
    const filtered = registeredUsers.filter((user) => {
      const firstName = user.first_name.toLowerCase();
      const lastName = user.last_name.toLowerCase();

      return searchWords.every((word) => firstName.startsWith(word) || lastName.startsWith(word));
    });

    setFilteredRegisteredUsers(filtered);
  };

  const handleManualCheckIn = async (userId: number) => {
    if (!event) {
      setErrorMessage('No event selected');
      return;
    }

    try {
      setCheckingInUserId(userId);
      await eventsApi.manualCheckInAttendee(event.id.toString(), userId.toString());
      await loadRegisteredUsers(event);
      setErrorMessage(null);
    } catch (error: any) {
      setErrorMessage(error.message || 'Failed to check in attendee');
    } finally {
      setCheckingInUserId(null);
    }
  };

  const handleCheckInConfirm = () => {
    if (!userToCheckIn) return;
    setUserToCheckIn(null);
    handleManualCheckIn(userToCheckIn.id);
  };

  const handleExport = () => {
    const usersToExport = searchTerm.trim() || showCheckedInUsers ? visibleRegisteredUsers : registeredUsers;

    if (!event || usersToExport.length === 0) {
      setErrorMessage('No registered users available to export');
      return;
    }

    try {
      let csvContent = 'Name,Email,Gender,Age,Birthday,Registration Date,Check-in Time,Status\n';

      usersToExport.forEach((user) => {
        const birthday = user.birthday ? formatUTCToLocal(user.birthday, false) : 'N/A';
        const registrationDate = user.registration_date ? formatUTCToLocal(user.registration_date, true) : 'N/A';
        const checkInDate = user.check_in_date ? formatUTCToLocal(user.check_in_date, true) : 'Not checked in';
        csvContent += `"${user.name}","${user.email}",${user.gender || 'N/A'},${user.age || 'N/A'},${birthday},${registrationDate},${checkInDate},${user.status}\n`;
      });

      downloadCsv(
        csvContent,
        `${event.name.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${searchTerm.trim() ? 'filtered_users' : 'registered_users'}.csv`
      );
    } catch (error) {
      setErrorMessage('Failed to export registered users');
    }
  };

  const visibleRegisteredUsers = showCheckedInUsers ? filteredRegisteredUsers.filter((attendee) => (attendee.status === 'Checked In') === showCheckedInUsers) : filteredRegisteredUsers;

  const handleEmailAttendees = () => {
    if (!event || registeredUsers.length === 0) {
      setErrorMessage('No registered users available to email.');
      return;
    }

    const recipients = Array.from(new Set(registeredUsers.map((user) => user.email).filter(Boolean)));
    if (recipients.length === 0) {
      setErrorMessage('No attendee email addresses are available.');
      return;
    }

    window.location.href = `mailto:?bcc=${encodeURIComponent(recipients.join(','))}&subject=${encodeURIComponent(`Saved & Single: ${event.name}`)}`;
  };

  return (
    <Modal onClose={onClose} size="xl" open={open}>
      <div className="modal-header fw-semibold">Registered Users</div>
      <div className="p-0 p-sm-2 modal-body overflow-y-auto">
        {errorMessage && (
          <div className="mb-3 alert alert-danger alert-dismissible" role="alert">
            {errorMessage}
            <button className="btn-close" type="button" aria-label="Close" onClick={() => setErrorMessage(null)} />
          </div>
        )}
        {registeredUsers.length > 0 ? (
          <>
            <div className="px-2 px-sm-0">
              <div className="mt-2 w-100">
                <label className="d-block">
                  <input className="form-control" placeholder="Search by name" value={searchTerm} onChange={handleSearchChange} />
                </label>
              </div>
            </div>
            <div className="d-flex align-items-center mt-1 mb-3">
              <button className={`btn ms-2 rounded-pill ${showAllUsers ? 'btn-primary' : 'btn-outline-secondary'}`} type="button" onClick={() => { setShowAllUsers(true); setShowCheckedInUsers(false); }}>
                All
              </button>
              <button className={`btn ms-2 rounded-pill ${showCheckedInUsers ? 'btn-primary' : 'btn-outline-secondary'}`} type="button" onClick={() => { setShowAllUsers(false); setShowCheckedInUsers(true); }}>
                Checked In
              </button>
              <p className="text-body-secondary small mb-0 ms-2"> Showing {visibleRegisteredUsers.length} of {registeredUsers.length} users </p>
            </div>
            
            <div className="table-responsive">
              <table className="table table-sm align-middle mb-0">
                <thead>
                  <tr>
                    {canManage && (
                      <th className="text-center">
                        <strong>Actions</strong>
                      </th>
                    )}
                    <th>
                      <strong>Name</strong>
                    </th>
                    {!isMobile && (
                      <>
                        <th><strong>Email</strong></th>
                        <th><strong>Check-in Time</strong></th>
                        <th><strong>Registered</strong></th>
                        <th><strong>Gender</strong></th>
                      </>
                    )}
                    <th className="text-center">
                      <strong>Age</strong>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRegisteredUsers.map((user) => (
                    <tr key={user.id}>
                      {canManage && (
                        <td className="text-center">
                          {user.status !== 'Checked In' && (
                            <button className="text-nowrap btn btn-success btn-sm" type="button" onClick={() => setUserToCheckIn(user)} disabled={checkingInUserId === user.id} > {checkingInUserId === user.id ? 'Checking In...' : 'Check In'} </button>
                          )}
                        </td>
                      )}
                      <td>{user.name}</td>
                      {!isMobile && (
                        <>
                          <td className="text-break">{user.email}</td>
                          <td>{user.check_in_date ? formatTableDateTime(user.check_in_date) : 'Not checked in'}</td>
                          <td>{user.registration_date ? formatTableDateTime(user.registration_date) : 'N/A'}</td>
                          <td>{user.gender}</td>
                        </>
                      )}
                      <td className="text-center">{user.age}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="p-3 text-center mb-0">No registered users found for this event.</p>
        )}
      </div>
      <ConfirmDialog open={!!userToCheckIn} title={`Check In ${userToCheckIn?.name}?`} confirmLabel="Yes" cancelLabel="No" onCancel={() => setUserToCheckIn(null)} onConfirm={handleCheckInConfirm} ></ConfirmDialog>
      <div className="d-flex justify-content-between px-3 py-3 modal-footer">
        <div>
          {canExport && registeredUsers.length > 0 && (
            <div className="d-flex gap-2 flex-wrap">
              <button className="btn btn-outline-primary" type="button" onClick={handleEmailAttendees}>
                <span className="me-2">{<i className="fa-solid fa-envelope" aria-hidden="true" />}</span>Email attendees
              </button>
              <button className="btn btn-outline-primary" type="button" onClick={handleExport}>
                <span className="me-2">{<i className="fa-solid fa-download" aria-hidden="true" />}</span>Export CSV
              </button>
            </div>
          )}
        </div>
        <button className="btn btn-link" type="button" onClick={onClose}> Close </button>
      </div>
    </Modal>
  );
};

export default ViewRegisteredUsers;
