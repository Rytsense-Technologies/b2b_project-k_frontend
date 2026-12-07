'use client';

import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import QuirriModal from '@/components/superadmin/QuirriModal';
import { QuirriSelect } from '@/components/superadmin/quirri-ui';
import { Icon } from '@/components/shared/module-ui';
import { academicsApi } from '@/lib/api/superadmin/academics';
import { eduVideoApi } from '@/lib/api/admin/eduVideo';
import { asList, apiErrorMessage } from '@/lib/api/superadmin/http';
import { collegesApi, departmentsApi, fetchData } from '@/lib/api/superadmin/modules';
import { fetchAllPages } from '@/lib/api/fetchAllPages';
import { useAsyncResource } from '@/hooks/useAsyncResource';

/**
 * Link existing content (an uploaded chapter video) to an academic-structure
 * chapter - for uploads made before Programmes / Subjects existed. Options are
 * limited to the content's own department. An old upload with no department (and, for Super Admin, no college)
 * asks for them first: it joins the college and department of the chapter it is linked to (D-27).
 */
export default function ChapterLinkModal({ job, onClose, onSaved }) {
  const [programId, setProgramId] = useState('');
  const [semesterId, setSemesterId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [saving, setSaving] = useState(false);

  const [collegeId, setCollegeId] = useState(String(job?.tenant_id || ''));
  const [pickedDepartmentId, setDepartmentId] = useState('');
  const departmentId = job?.department_id || pickedDepartmentId;
  const needsCollege = !job?.department_id && !job?.tenant_id;
  const needsDepartment = !job?.department_id;

  const { data: collegeData, loading: collegesLoading } = useAsyncResource(
    () => (needsCollege
      ? fetchAllPages((p) => fetchData(() => collegesApi.list({ is_active: true, ...p })))
      : Promise.resolve(null)),
    [needsCollege],
    { lookup: 'colleges' },
  );
  const { data: departmentData, loading: departmentsLoading } = useAsyncResource(
    () => (needsDepartment && collegeId
      ? fetchAllPages((p) => fetchData(() => departmentsApi.list({ is_active: true, college_id: collegeId, ...p })))
      : Promise.resolve(null)),
    [needsDepartment, collegeId],
    { lookup: 'departments' },
  );

  const { data: programData, loading: programsLoading, error: programsError } = useAsyncResource(
    () => (departmentId
      ? fetchData(() => academicsApi.listPrograms({ department_id: departmentId }))
      : Promise.resolve(null)),
    [departmentId],
  );
  const programs = useMemo(() => asList(programData, []), [programData]);
  const { data: programDetail } = useAsyncResource(
    () => (programId ? fetchData(() => academicsApi.getProgram(programId)) : Promise.resolve(null)),
    [programId],
    { lookup: 'semesters' },
  );
  const semesters = (programDetail?.semesters || []).filter((s) => s.is_active !== false);
  const { data: subjectData, loading: subjectLoading, error: subjectError } = useAsyncResource(
    () => (semesterId ? fetchData(() => academicsApi.listSubjects(semesterId)) : Promise.resolve(null)),
    [semesterId],
    { lookup: 'subjects' },
  );
  const subjects = asList(subjectData, []);
  const { data: chapterData, loading: chapterLoading, error: chapterError } = useAsyncResource(
    () => (subjectId ? fetchData(() => academicsApi.listChapters(subjectId)) : Promise.resolve(null)),
    [subjectId],
    { lookup: 'chapters' },
  );
  const chapters = asList(chapterData, []);
  // D-35: enable as soon as the parent is chosen and the list has finished loading with rows.
  // Do not keep the control disabled across the loading→loaded gap (that looked like “stuck”).
  const subjectDisabled = !semesterId || subjectLoading || Boolean(subjectError) || (!subjectLoading && !subjects.length);
  const chapterDisabled = !subjectId || chapterLoading || Boolean(chapterError) || (!chapterLoading && !chapters.length);

  const save = async (nextChapterId) => {
    setSaving(true);
    try {
      await eduVideoApi.setChapter(job.job_id, nextChapterId);
      toast.success(nextChapterId ? 'Linked to the chapter' : 'Chapter link removed');
      await onSaved();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not update the chapter link'));
    } finally {
      setSaving(false);
    }
  };

  const noProgrammes = Boolean(departmentId) && !programsLoading && !programsError && !programs.length;
  const published = Boolean(job.published_at);
  const resetFrom = (level) => {
    if (level <= 0) setDepartmentId('');
    setProgramId('');
    setSemesterId('');
    setSubjectId('');
    setChapterId('');
  };

  return (
    <QuirriModal
      open
      onClose={onClose}
      title="Link to a chapter"
      crumb={job.chapter_title || 'Untitled chapter'}
      wide
      footer={(
        <>
          <button type="button" className="sd-btn sd-btn--ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <div className="right">
            {job.chapter_id && !published ? (
              <button type="button" className="sd-btn sd-btn--ghost" onClick={() => save(null)} disabled={saving}>
                Remove link
              </button>
            ) : null}
            <button type="button" className="sd-btn sd-btn--amber" onClick={() => save(chapterId)} disabled={saving || !chapterId || published}>
              <Icon name="tick" size={16} /> {saving ? 'Saving…' : 'Link chapter'}
            </button>
          </div>
        </>
      )}
    >
      <div className="un-form sa-form">
        <p className="ad-muted">
          {job.chapter_path ? <>Currently linked to <b>{job.chapter_path}</b>. </> : 'Not linked to the academic structure yet. '}
          Linked content appears under its subject in the student classroom, in course order.
        </p>
        {published ? (
          <p className="ad-muted" role="alert">This video is published. Unpublish it first, then link it and publish it again.</p>
        ) : null}
        {needsDepartment && !published ? (
          <div className="grid2">
            {needsCollege ? (
              <QuirriSelect
                id="link-college"
                label="College"
                value={collegeId}
                onChange={(e) => { setCollegeId(e.target.value); resetFrom(0); }}
                placeholder={collegesLoading ? 'Loading colleges…' : 'Select college'}
                disabled={collegesLoading}
                options={asList(collegeData, []).map((c) => ({ value: String(c.id), label: c.name || c.code }))}
              />
            ) : null}
            <QuirriSelect
              id="link-department"
              label="Department"
              value={pickedDepartmentId}
              onChange={(e) => { setDepartmentId(e.target.value); resetFrom(1); }}
              placeholder={!collegeId ? 'Select a college first' : departmentsLoading ? 'Loading departments…' : 'Select department'}
              disabled={!collegeId || departmentsLoading}
              options={asList(departmentData, []).map((d) => ({ value: String(d.id), label: d.name || d.code }))}
            />
          </div>
        ) : null}
        {published ? null : !departmentId ? (
          <p className="ad-muted">This old upload has no {needsCollege ? 'college' : 'department'}. Choose where it belongs, then pick its chapter.</p>
        ) : programsError ? (
          <p className="ad-muted" role="alert">Could not load this department&apos;s programmes. Close this window and try again.</p>
        ) : noProgrammes ? (
          <p className="ad-muted">This department has no programmes yet. Add them under Academic structure first.</p>
        ) : (
          <div className="grid2">
            <QuirriSelect
              id="link-programme"
              label="Programme"
              value={programId}
              onChange={(e) => { setProgramId(e.target.value); setSemesterId(''); setSubjectId(''); setChapterId(''); }}
              placeholder={programsLoading ? 'Loading programmes…' : 'Select programme'}
              disabled={programsLoading}
              options={programs.map((p) => ({ value: p.id, label: p.code ? `${p.name} (${p.code})` : p.name }))}
            />
            <QuirriSelect
              id="link-semester"
              label="Semester"
              value={semesterId}
              onChange={(e) => { setSemesterId(e.target.value); setSubjectId(''); setChapterId(''); }}
              placeholder={programId ? 'Select semester' : 'Select a programme first'}
              disabled={!programId || !semesters.length}
              options={semesters.map((s) => ({ value: s.id, label: s.name }))}
            />
            <QuirriSelect
              id="link-subject"
              label="Subject"
              value={subjectId}
              onChange={(e) => { setSubjectId(e.target.value); setChapterId(''); }}
              placeholder={
                !semesterId ? 'Select a semester first'
                  : subjectLoading ? 'Loading subjects…'
                  : subjectError ? 'Could not load subjects'
                  : subjects.length ? 'Select subject'
                  : 'No subjects in this semester'
              }
              disabled={subjectDisabled}
              options={subjects.map((s) => ({ value: s.id, label: s.code ? `${s.name} (${s.code})` : s.name }))}
            />
            <QuirriSelect
              id="link-chapter"
              label="Chapter"
              value={chapterId}
              onChange={(e) => setChapterId(e.target.value)}
              placeholder={
                !subjectId ? 'Select a subject first'
                  : chapterLoading ? 'Loading chapters…'
                  : chapterError ? 'Could not load chapters'
                  : chapters.length ? 'Select chapter'
                  : 'No chapters in this subject'
              }
              disabled={chapterDisabled}
              options={chapters.map((c) => ({ value: c.id, label: `${c.position}. ${c.title}` }))}
            />
          </div>
        )}
      </div>
    </QuirriModal>
  );
}
